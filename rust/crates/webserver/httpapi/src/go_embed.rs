//! `map[string]any` 응답의 조립.

use std::collections::BTreeMap;

use otter_gocompat::json::{self, RawMessage};
use serde::Serialize;

/// Go `map[string]any`. 직렬화할 때 키 순서로 정렬된다.
pub(crate) type Obj = BTreeMap<&'static str, RawMessage>;

/// 값 하나를 `Obj` 의 칸으로 만든다.
pub(crate) fn raw<T: Serialize + ?Sized>(v: &T) -> RawMessage {
    RawMessage(json::marshal(v).unwrap_or_default())
}
