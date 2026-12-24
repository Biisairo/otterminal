use otter_webserver_domain_contextpolicy::*;

#[test]
fn policy_grades_and_defaults() {
    let p = ContextPolicy::default_policy();
    assert_eq!(p.grade(0.69, 0), LEVEL_OK);
    assert_eq!(p.grade(0.70, 0), LEVEL_WARN);
    assert_eq!(p.grade(0.85, 0), LEVEL_CRITICAL);
    assert_eq!(p.grade(0.0, 1), LEVEL_CRITICAL);
    let swapped = ContextPolicy {
        warn_ratio: 0.9,
        critical_ratio: 0.5,
        ..ContextPolicy::default()
    };
    assert_eq!(swapped.grade(0.6, 0), LEVEL_WARN);
    assert_eq!(swapped.grade(0.95, 0), LEVEL_CRITICAL);
    assert_eq!(p.level(720_000, 0), LEVEL_CRITICAL);
    assert!((p.ratio(360) - 0.0005).abs() < 1e-12);
    assert_eq!(DEFAULT_WINDOW_TOKENS, 200_000.0);
}

#[test]
fn window_for_model_follows_adapter() {
    assert_eq!(window_for_model("claude", ""), Some(1_000_000.0));
    assert_eq!(
        window_for_model(" claude ", "claude-opus-5"),
        Some(1_000_000.0)
    );
    assert_eq!(window_for_model("omp", "x"), None);
    assert_eq!(window_for_model("nope", "x"), None);
}

#[test]
fn window_widens_by_step_then_to_the_observed_value() {
    assert_eq!(widen_window(200_000.0, 100.0), 200_000.0);
    assert_eq!(widen_window(200_000.0, 300_000.0), 1_000_000.0);
    assert_eq!(widen_window(200_000.0, 3e6), 3e6);
}
