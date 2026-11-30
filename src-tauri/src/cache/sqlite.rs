use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, RwLock};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};

use super::CacheError;

const MAX_MEM_TILES: usize = 1024;

#[derive(Debug, Clone, Hash, PartialEq, Eq)]
struct TileKey {
    provider: String,
    z: u32,
    x: u32,
    y: u32,
}

#[derive(Debug, Clone)]
pub struct CachedTile {
    pub data: Vec<u8>,
    pub content_type: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CacheStats {
    pub esri_tile_count: usize,
    pub dem_tile_count: usize,
    pub total_tile_count: usize,
    pub db_size_bytes: u64,
    pub db_path: String,
    pub local_hgt_dir: Option<String>,
}

pub struct TileCache {
    conn: Mutex<Connection>,
    mem: RwLock<HashMap<TileKey, CachedTile>>,
    http: reqwest::Client,
    db_path: PathBuf,
    local_hgt_dir: RwLock<Option<PathBuf>>,
}

impl TileCache {
    pub fn open_default() -> Result<Arc<Self>, CacheError> {
        let base_dir = dirs::cache_dir()
            .unwrap_or_else(std::env::temp_dir)
            .join("missiond");
        fs::create_dir_all(&base_dir)?;
        let db_path = base_dir.join("cache.sqlite");
        Self::open_at(&db_path)
    }

    pub fn open_at(db_path: &Path) -> Result<Arc<Self>, CacheError> {
        if let Some(parent) = db_path.parent() {
            fs::create_dir_all(parent)?;
        }
        let conn = Connection::open(db_path)?;
        conn.pragma_update(None, "journal_mode", "WAL")?;
        conn.pragma_update(None, "synchronous", "NORMAL")?;
        Self::init_schema(&conn)?;
        Ok(Arc::new(Self::from_conn(conn, db_path.to_path_buf())))
    }

    pub fn new_in_memory() -> Result<Arc<Self>, CacheError> {
        let conn = Connection::open_in_memory()?;
        Self::init_schema(&conn)?;
        Ok(Arc::new(Self::from_conn(conn, PathBuf::from(":memory:"))))
    }

    fn init_schema(conn: &Connection) -> Result<(), CacheError> {
        conn.execute_batch(
            "CREATE TABLE IF NOT EXISTS tiles (
                provider TEXT NOT NULL,
                z INTEGER NOT NULL,
                x INTEGER NOT NULL,
                y INTEGER NOT NULL,
                data BLOB NOT NULL,
                content_type TEXT NOT NULL,
                fetched_at INTEGER NOT NULL,
                PRIMARY KEY (provider, z, x, y)
            );",
        )?;
        Ok(())
    }

    fn from_conn(conn: Connection, db_path: PathBuf) -> Self {
        let http = reqwest::Client::builder()
            .timeout(Duration::from_secs(12))
            .user_agent("MissionD/0.1 (ArduPilot Offline Mission Planner)")
            .build()
            .unwrap_or_else(|_| reqwest::Client::new());

        Self {
            conn: Mutex::new(conn),
            mem: RwLock::new(HashMap::new()),
            http,
            db_path,
            local_hgt_dir: RwLock::new(None),
        }
    }

    pub fn set_local_hgt_dir(&self, dir: Option<String>) {
        let mut guard = self.local_hgt_dir.write().unwrap();
        *guard = dir.filter(|s| !s.trim().is_empty()).map(PathBuf::from);
    }

    pub fn get_local_hgt_dir(&self) -> Option<PathBuf> {
        self.local_hgt_dir.read().unwrap().clone()
    }

    pub fn get_cached(&self, provider: &str, z: u32, x: u32, y: u32) -> Option<CachedTile> {
        let key = TileKey {
            provider: provider.to_string(),
            z,
            x,
            y,
        };
        if let Some(hit) = self.mem.read().unwrap().get(&key).cloned() {
            return Some(hit);
        }

        let conn = self.conn.lock().unwrap();
        let row: Option<(Vec<u8>, String)> = conn
            .query_row(
                "SELECT data, content_type FROM tiles WHERE provider = ?1 AND z = ?2 AND x = ?3 AND y = ?4",
                params![provider, z, x, y],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .ok();
        drop(conn);

        if let Some((data, content_type)) = row {
            let tile = CachedTile { data, content_type };
            self.insert_mem(key, tile.clone());
            return Some(tile);
        }
        None
    }

    pub fn put_cached(
        &self,
        provider: &str,
        z: u32,
        x: u32,
        y: u32,
        data: Vec<u8>,
        content_type: &str,
    ) -> Result<(), CacheError> {
        let now = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_secs() as i64;
        {
            let conn = self.conn.lock().unwrap();
            conn.execute(
                "INSERT OR REPLACE INTO tiles (provider, z, x, y, data, content_type, fetched_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                params![provider, z, x, y, &data, content_type, now],
            )?;
        }
        let key = TileKey {
            provider: provider.to_string(),
            z,
            x,
            y,
        };
        self.insert_mem(
            key,
            CachedTile {
                data,
                content_type: content_type.to_string(),
            },
        );
        Ok(())
    }

    fn insert_mem(&self, key: TileKey, tile: CachedTile) {
        let mut mem = self.mem.write().unwrap();
        if mem.len() >= MAX_MEM_TILES {
            mem.clear();
        }
        mem.insert(key, tile);
    }

    pub async fn get_or_fetch_esri_tile(
        &self,
        style: &str,
        z: u32,
        y: u32,
        x: u32,
    ) -> Result<CachedTile, CacheError> {
        let provider = format!("esri-{style}");
        if let Some(hit) = self.get_cached(&provider, z, x, y) {
            return Ok(hit);
        }

        let url = match style {
            "imagery" => format!(
                "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
            ),
            "hybrid" => format!(
                "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}"
            ),
            "topo" => format!(
                "https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}"
            ),
            "street" => format!(
                "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}"
            ),
            other => return Err(CacheError::UnknownStyle(other.to_string())),
        };

        let resp = self.http.get(&url).send().await?;
        let status = resp.status().as_u16();
        if status != 200 {
            return Err(CacheError::UpstreamStatus(status));
        }
        let content_type = resp
            .headers()
            .get(reqwest::header::CONTENT_TYPE)
            .and_then(|v| v.to_str().ok())
            .unwrap_or("image/jpeg")
            .to_string();
        let data = resp.bytes().await?.to_vec();
        self.put_cached(&provider, z, x, y, data.clone(), &content_type)?;
        Ok(CachedTile { data, content_type })
    }

    pub async fn get_or_fetch_terrarium_tile(
        &self,
        z: u32,
        x: u32,
        y: u32,
    ) -> Result<CachedTile, CacheError> {
        const PROVIDER: &str = "terrarium";
        if let Some(hit) = self.get_cached(PROVIDER, z, x, y) {
            return Ok(hit);
        }

        let url = format!("https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png");
        let resp = self.http.get(&url).send().await?;
        let status = resp.status().as_u16();
        if status != 200 {
            return Err(CacheError::UpstreamStatus(status));
        }
        let data = resp.bytes().await?.to_vec();
        self.put_cached(PROVIDER, z, x, y, data.clone(), "image/png")?;
        Ok(CachedTile {
            data,
            content_type: "image/png".to_string(),
        })
    }

    pub fn stats(&self) -> Result<CacheStats, CacheError> {
        let conn = self.conn.lock().unwrap();
        let esri_tile_count: usize = conn.query_row(
            "SELECT COUNT(*) FROM tiles WHERE provider LIKE 'esri-%'",
            [],
            |r| r.get(0),
        )?;
        let dem_tile_count: usize = conn.query_row(
            "SELECT COUNT(*) FROM tiles WHERE provider = 'terrarium'",
            [],
            |r| r.get(0),
        )?;
        let db_size_bytes = fs::metadata(&self.db_path).map(|m| m.len()).unwrap_or(0);
        Ok(CacheStats {
            esri_tile_count,
            dem_tile_count,
            total_tile_count: esri_tile_count + dem_tile_count,
            db_size_bytes,
            db_path: self.db_path.to_string_lossy().into_owned(),
            local_hgt_dir: self
                .get_local_hgt_dir()
                .map(|p| p.to_string_lossy().into_owned()),
        })
    }

    pub fn clear(&self) -> Result<(), CacheError> {
        {
            let conn = self.conn.lock().unwrap();
            conn.execute("DELETE FROM tiles", [])?;
        }
        self.mem.write().unwrap().clear();
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sqlite_in_memory_cache_roundtrip() {
        let cache = TileCache::new_in_memory().expect("init mem cache");
        assert!(cache.get_cached("esri-imagery", 12, 100, 200).is_none());

        cache
            .put_cached("esri-imagery", 12, 100, 200, vec![1, 2, 3, 4], "image/jpeg")
            .expect("put");
        cache
            .put_cached("terrarium", 12, 100, 200, vec![5, 6, 7], "image/png")
            .expect("put dem");

        let hit = cache
            .get_cached("esri-imagery", 12, 100, 200)
            .expect("cache hit");
        assert_eq!(hit.data, vec![1, 2, 3, 4]);
        assert_eq!(hit.content_type, "image/jpeg");

        let stats = cache.stats().expect("stats");
        assert_eq!(stats.esri_tile_count, 1);
        assert_eq!(stats.dem_tile_count, 1);
        assert_eq!(stats.total_tile_count, 2);

        cache.clear().expect("clear");
        assert_eq!(cache.stats().unwrap().total_tile_count, 0);
    }
}
