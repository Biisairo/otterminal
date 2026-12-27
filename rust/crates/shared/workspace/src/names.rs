use crate::WsTab;

pub const DEFAULT_TAB_NAME: &str = "Shell";
const NAME_SOURCE_AUTO: &str = "auto";
pub const NAME_SOURCE_MANUAL: &str = "manual";

/// web/js/core/layout-tree.js 의 tabNameSource 와 같은 규칙이다 (FR-TAN-1/3/4).
pub fn tab_name_is_auto(t: &WsTab) -> bool {
    match t.kind.as_str() {
        // FR-TAN-3: 이름이 콘텐츠에서 파생된다.
        "editor" | "run" | "git" | "settings" => return false,
        _ => {}
    }
    match t.name_source.as_str() {
        NAME_SOURCE_AUTO => true,
        NAME_SOURCE_MANUAL => false,
        // FR-TAN-4: 구 워크스페이스에는 필드가 없다. 기본 이름이면 auto 다.
        _ => t.name == DEFAULT_TAB_NAME,
    }
}

/// 화면에 보이는 이름이다 (layout-tree.js 의 tabName). auto 인 탭만 파생 이름을 받는다.
/// 설정은 파생 이름이 실제로 쓰일 때만 묻는다.
pub fn tab_display_name<'a>(
    name: &'a str,
    auto: bool,
    fg: &'a str,
    enabled: impl FnOnce() -> bool,
) -> &'a str {
    if auto && !fg.is_empty() && enabled() {
        fg
    } else {
        name
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tab(kind: &str, name: &str, source: &str) -> WsTab {
        WsTab {
            kind: kind.into(),
            name: name.into(),
            name_source: source.into(),
            ..Default::default()
        }
    }

    #[test]
    fn auto_name_rule() {
        for (kind, name, source, want) in [
            ("terminal", DEFAULT_TAB_NAME, "", true),
            ("terminal", "내작업", "", false),
            ("terminal", "내작업", NAME_SOURCE_AUTO, true),
            ("terminal", DEFAULT_TAB_NAME, NAME_SOURCE_MANUAL, false),
            ("settings", "설정", "", false),
            ("settings", DEFAULT_TAB_NAME, NAME_SOURCE_AUTO, false),
        ] {
            assert_eq!(
                tab_name_is_auto(&tab(kind, name, source)),
                want,
                "{kind} {name} {source}"
            );
        }
    }

    #[test]
    fn display_name_asks_the_setting_only_when_it_matters() {
        let never = || -> bool { panic!("설정을 묻지 않는다") };
        assert_eq!(tab_display_name("설정", false, "vim", never), "설정");
        assert_eq!(tab_display_name("Shell", true, "", never), "Shell");
        assert_eq!(tab_display_name("Shell", true, "vim", || true), "vim");
        assert_eq!(tab_display_name("Shell", true, "vim", || false), "Shell");
    }
}
