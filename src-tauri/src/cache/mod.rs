use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};
use tokio::sync::RwLock;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CacheEntry {
    pub key: String,
    pub payload: serde_json::Value,
    pub expires_at_ms: u64,
    pub stored_at_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CacheStats {
    pub entry_count: usize,
    pub valid_count: usize,
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

pub struct CacheStore {
    cache_path: PathBuf,
    entries: RwLock<HashMap<String, CacheEntry>>,
}

impl CacheStore {
    pub fn open(app_data_dir: &Path) -> Self {
        let _ = fs::create_dir_all(app_data_dir);
        let cache_path = app_data_dir.join("tarbooztube_cache.json");
        let mut entries: HashMap<String, CacheEntry> = if cache_path.exists() {
            fs::read_to_string(&cache_path)
                .ok()
                .and_then(|s| serde_json::from_str(&s).ok())
                .unwrap_or_default()
        } else {
            HashMap::new()
        };

        let now = now_ms();
        entries.retain(|_, v| v.expires_at_ms > now);

        Self {
            cache_path,
            entries: RwLock::new(entries),
        }
    }

    pub async fn get<T: for<'de> Deserialize<'de>>(&self, key: &str) -> Option<T> {
        let now = now_ms();
        let guard = self.entries.read().await;
        let entry = guard.get(key)?;
        if entry.expires_at_ms <= now {
            return None;
        }
        serde_json::from_value::<T>(entry.payload.clone()).ok()
    }

    pub async fn set<T: Serialize>(&self, key: &str, value: &T, ttl_seconds: u64) {
        if ttl_seconds == 0 {
            return;
        }
        let Ok(payload) = serde_json::to_value(value) else {
            return;
        };
        let now = now_ms();
        let entry = CacheEntry {
            key: key.to_string(),
            payload,
            stored_at_ms: now,
            expires_at_ms: now.saturating_add(ttl_seconds.saturating_mul(1000)),
        };

        let mut guard = self.entries.write().await;
        guard.retain(|_, v| v.expires_at_ms > now);
        if guard.len() > 300 {
            // Evict oldest entry when cache grows large
            if let Some(oldest_key) = guard
                .iter()
                .min_by_key(|(_, v)| v.stored_at_ms)
                .map(|(k, _)| k.clone())
            {
                guard.remove(&oldest_key);
            }
        }
        guard.insert(key.to_string(), entry);
        let _ = self.persist_locked(&guard);
    }

    pub async fn clear(&self) {
        let mut guard = self.entries.write().await;
        guard.clear();
        let _ = self.persist_locked(&guard);
    }

    pub async fn stats(&self) -> CacheStats {
        let now = now_ms();
        let guard = self.entries.read().await;
        let valid_count = guard.values().filter(|e| e.expires_at_ms > now).count();
        CacheStats {
            entry_count: guard.len(),
            valid_count,
        }
    }

    fn persist_locked(&self, map: &HashMap<String, CacheEntry>) -> std::io::Result<()> {
        let tmp = self.cache_path.with_extension("json.tmp");
        let raw = serde_json::to_string(map).unwrap_or_else(|_| "{}".to_string());
        fs::write(&tmp, raw)?;
        fs::rename(&tmp, &self.cache_path)?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn test_cache_set_get_and_clear() {
        let dir = std::env::temp_dir().join(format!("tarbooztube_cache_{}", now_ms()));
        let cache = CacheStore::open(&dir);
        cache.set("k1", &"hello".to_string(), 60).await;
        let val: Option<String> = cache.get("k1").await;
        assert_eq!(val.as_deref(), Some("hello"));
        cache.clear().await;
        let val_after: Option<String> = cache.get("k1").await;
        assert!(val_after.is_none());
        let _ = fs::remove_dir_all(&dir);
    }
}
