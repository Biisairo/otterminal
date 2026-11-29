//! 적용 테마와 웹 UI 토큰을 egui 화면에 대응시킨다 (FR-GUI-73).
//! 색은 `theme`·`contrast` 파생에서만 오고, 치수는 웹 `style*.css` 의 토큰을 따른다.

use eframe::egui;
use egui::{
    Align, Color32, CornerRadius, FontFamily, FontId, Layout, Margin, Response, RichText, Sense,
    Shadow, Stroke, TextStyle, Ui, Vec2, Visuals,
};

use crate::contrast;
use crate::theme::{Mode, Theme, parse_color};

const ANSI_KEYS: [&str; 16] = [
    "black",
    "red",
    "green",
    "yellow",
    "blue",
    "magenta",
    "cyan",
    "white",
    "brightBlack",
    "brightRed",
    "brightGreen",
    "brightYellow",
    "brightBlue",
    "brightMagenta",
    "brightCyan",
    "brightWhite",
];

/// 웹 `--sp-*` 단이다.
pub const SP_1: f32 = 2.0;
pub const SP_2: f32 = 4.0;
pub const SP_3: f32 = 6.0;
pub const SP_4: f32 = 8.0;
pub const SP_6: f32 = 12.0;
pub const SP_7: f32 = 16.0;
pub const SP_8: f32 = 24.0;
/// 웹 `--radius-*` 이다.
const RADIUS_SM: u8 = 4;
const RADIUS_MD: u8 = 6;
const RADIUS_LG: u8 = 8;
/// 웹 `--ui-btn-h`·`--panel-head-h` 다.
pub const BTN_H: f32 = 26.0;
pub const PANEL_HEAD_H: f32 = 32.0;
/// 활성 탭·행의 띠 두께다 (웹 `.ui-panel-tab.active` 의 2px).
const MARK_W: f32 = 2.0;
/// 웹 `--ui-btn-px` 다.
const BTN_PX: f32 = 10.0;
/// 글자 크기다. 웹 `--fs-*` 의 비율을 데스크톱 창 크기에 맞춰 한 단 올렸다.
pub const FS_SM: f32 = 12.0;
const FS_MD: f32 = 13.0;
pub const FS_LG: f32 = 15.0;
const FS_XL: f32 = 19.0;
pub const FS_MONO: f32 = 12.5;
/// 웹 `--accent-hover`·`--accent-active`·`--accent-subtle`·`--danger-subtle` 의 알파다.
const ACCENT_HOVER_A: f32 = 0.10;
const ACCENT_ACTIVE_A: f32 = 0.12;
const ACCENT_SUBTLE_A: f32 = 0.08;
const DANGER_SUBTLE_A: f32 = 0.12;
const DANGER_STRONG_A: f32 = 0.20;
/// 글자 선택 바탕의 강조색 비율이다. 글자가 선택 바탕 위에서도 읽혀야 한다.
const SELECTION_ACCENT: f32 = 0.35;
/// 웹 `--shadow-2` 에 가까운 모달 그림자다.
const MODAL_SHADOW_BLUR: u8 = 24;
const MODAL_SHADOW_Y: i8 = 8;
const MODAL_SHADOW_A: u8 = 96;
const CHECK_ICON: f32 = 14.0;

fn color(c: [u8; 4]) -> Color32 {
    Color32::from_rgba_unmultiplied(c[0], c[1], c[2], c[3])
}

fn hex(s: &str) -> Option<Color32> {
    parse_color(s).map(color)
}

fn alpha(c: Color32, a: f32) -> Color32 {
    Color32::from_rgba_unmultiplied(c.r(), c.g(), c.b(), (a * 255.0).round() as u8)
}

/// 화면이 쓰는 색 한 벌이다. 웹 `themeVarsOf` 의 CSS 변수와 이름이 짝을 이룬다.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Palette {
    pub dark: bool,
    pub bg: Color32,
    pub side: Color32,
    pub bg_alt: Color32,
    pub border: Color32,
    pub border_strong: Color32,
    pub accent: Color32,
    pub accent_border: Color32,
    pub accent_text: Color32,
    pub accent_hover: Color32,
    pub accent_active: Color32,
    pub accent_subtle: Color32,
    pub text: Color32,
    pub bright: Color32,
    pub muted: Color32,
    pub hint: Color32,
    pub danger: Color32,
    pub danger_text: Color32,
    pub danger_subtle: Color32,
    pub danger_strong: Color32,
    pub focus: Color32,
    pub term_bg: Color32,
    pub term_fg: Color32,
}

impl Palette {
    fn fallback(dark: bool) -> Self {
        let v = if dark { Visuals::dark() } else { Visuals::light() };
        let accent = v.hyperlink_color;
        let text = v.text_color();
        Self {
            dark,
            bg: v.panel_fill,
            side: v.extreme_bg_color,
            bg_alt: v.faint_bg_color,
            border: v.window_stroke.color,
            border_strong: v.widgets.inactive.fg_stroke.color,
            accent,
            accent_border: accent,
            accent_text: accent,
            accent_hover: alpha(accent, ACCENT_HOVER_A),
            accent_active: alpha(accent, ACCENT_ACTIVE_A),
            accent_subtle: alpha(accent, ACCENT_SUBTLE_A),
            text,
            bright: v.strong_text_color(),
            muted: v.weak_text_color(),
            hint: v.weak_text_color(),
            danger: v.error_fg_color,
            danger_text: v.error_fg_color,
            danger_subtle: alpha(v.error_fg_color, DANGER_SUBTLE_A),
            danger_strong: alpha(v.error_fg_color, DANGER_STRONG_A),
            focus: accent,
            term_bg: v.extreme_bg_color,
            term_fg: text,
        }
    }
}

pub fn palette(t: &Theme) -> Palette {
    let dark = t.mode == Mode::Dark;
    let base = Palette::fallback(dark);
    let Some(k) = contrast::derive(t) else {
        return base;
    };
    let ui = |key: &str| t.ui.get(key).and_then(|v| hex(v));
    let pick = |s: &str, fb: Color32| hex(s).unwrap_or(fb);
    let bg = ui("bg").unwrap_or(base.bg);
    let accent = ui("accent").unwrap_or(base.accent);
    let danger = ui("danger").unwrap_or(base.danger);
    let accent_border = ui("accentBorder").unwrap_or(accent);
    let text = pick(&k.text, base.text);
    Palette {
        dark,
        bg,
        side: ui("sidebarBg").unwrap_or(base.side),
        bg_alt: pick(&k.bg_alt, base.bg_alt),
        border: ui("border").unwrap_or(base.border),
        border_strong: pick(&k.border_strong, base.border_strong),
        accent,
        accent_border,
        accent_text: pick(&k.accent_text, accent),
        accent_hover: alpha(accent, ACCENT_HOVER_A),
        accent_active: alpha(accent, ACCENT_ACTIVE_A),
        accent_subtle: alpha(accent, ACCENT_SUBTLE_A),
        text,
        bright: pick(&k.text_bright, base.bright),
        muted: pick(&k.text_muted, base.muted),
        hint: pick(&k.text_hint, base.hint),
        danger,
        danger_text: pick(&k.danger_text, danger),
        danger_subtle: alpha(danger, DANGER_SUBTLE_A),
        danger_strong: alpha(danger, DANGER_STRONG_A),
        focus: pick(&k.focus_ring, accent),
        term_bg: t.term_color("background").map_or(bg, color),
        term_fg: t.term_color("foreground").map_or(text, color),
    }
}

#[cfg(test)]
pub fn visuals(t: &Theme) -> Visuals {
    visuals_of(&palette(t))
}

fn visuals_of(p: &Palette) -> Visuals {
    let mut v = if p.dark { Visuals::dark() } else { Visuals::light() };
    v.panel_fill = p.bg;
    v.window_fill = p.bg;
    v.extreme_bg_color = p.bg;
    v.text_edit_bg_color = Some(p.bg);
    v.faint_bg_color = p.bg_alt;
    v.code_bg_color = p.bg_alt;
    v.window_stroke = Stroke::new(1.0, p.border_strong);
    v.window_corner_radius = CornerRadius::same(RADIUS_LG);
    v.menu_corner_radius = CornerRadius::same(RADIUS_MD);
    v.window_shadow = Shadow {
        offset: [0, MODAL_SHADOW_Y],
        blur: MODAL_SHADOW_BLUR,
        spread: 0,
        color: Color32::from_black_alpha(MODAL_SHADOW_A),
    };
    v.popup_shadow = v.window_shadow;
    v.weak_text_color = Some(p.muted);
    v.hyperlink_color = p.accent_text;
    v.error_fg_color = p.danger_text;
    v.warn_fg_color = p.danger_text;
    v.selection.bg_fill = p.accent.gamma_multiply(SELECTION_ACCENT);
    v.selection.stroke = Stroke::new(1.0, p.bright);
    v.text_cursor.stroke = Stroke::new(MARK_W, p.accent);
    v.striped = false;
    v.indent_has_left_vline = false;
    let radius = CornerRadius::same(RADIUS_SM);
    let w = &mut v.widgets;
    for s in [
        &mut w.noninteractive,
        &mut w.inactive,
        &mut w.hovered,
        &mut w.active,
        &mut w.open,
    ] {
        s.corner_radius = radius;
        s.expansion = 0.0;
        s.bg_fill = p.bg;
        s.bg_stroke = Stroke::new(1.0, p.border);
    }
    w.noninteractive.weak_bg_fill = p.bg;
    w.noninteractive.fg_stroke = Stroke::new(1.0, p.text);
    w.inactive.weak_bg_fill = Color32::TRANSPARENT;
    w.inactive.fg_stroke = Stroke::new(1.0, p.text);
    for s in [&mut w.hovered, &mut w.open] {
        s.weak_bg_fill = p.accent_active;
        s.bg_stroke = Stroke::new(1.0, p.accent_border);
        s.fg_stroke = Stroke::new(1.0, p.accent_text);
    }
    w.active.weak_bg_fill = p.accent_active;
    w.active.bg_stroke = Stroke::new(1.0, p.accent);
    w.active.fg_stroke = Stroke::new(1.0, p.accent_text);
    v
}

/// 테마를 창 전체에 입힌다. 다크·라이트 두 슬롯에 같은 값을 넣어 OS 테마 전환에 덮이지 않게 한다.
pub fn apply(ctx: &egui::Context, p: &Palette) {
    let v = visuals_of(p);
    ctx.all_styles_mut(|s| {
        s.visuals = v.clone();
        let sp = &mut s.spacing;
        sp.item_spacing = Vec2::new(SP_4, SP_3);
        sp.button_padding = Vec2::new(BTN_PX, SP_2);
        sp.interact_size.y = BTN_H;
        sp.icon_width = CHECK_ICON;
        sp.icon_width_inner = CHECK_ICON / 2.0;
        sp.icon_spacing = SP_4;
        sp.menu_margin = Margin::same(SP_2 as i8);
        sp.window_margin = Margin::same(SP_7 as i8);
        s.text_styles = [
            (TextStyle::Small, FontId::new(FS_SM, FontFamily::Proportional)),
            (TextStyle::Body, FontId::new(FS_MD, FontFamily::Proportional)),
            (TextStyle::Button, FontId::new(FS_MD, FontFamily::Proportional)),
            (TextStyle::Heading, FontId::new(FS_XL, FontFamily::Proportional)),
            (TextStyle::Monospace, FontId::new(FS_MONO, FontFamily::Monospace)),
        ]
        .into();
    });
}

/// ANSI 16색이다. 터미널 테마에 없으면 `None`(기본 글자색)이다.
pub fn ansi(t: &Theme, idx: u8) -> Option<Color32> {
    ANSI_KEYS
        .get(usize::from(idx))
        .and_then(|k| t.term_color(k))
        .map(color)
}

// ── 위젯 ─────────────────────────────────────────────

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Kind {
    Normal,
    Primary,
    Danger,
    Ghost,
}

/// 웹 `.ui-btn`·`-primary`·`-danger`·`-ghost` 와 같은 단추다.
pub fn button(ui: &mut Ui, p: &Palette, kind: Kind, enabled: bool, text: &str) -> Response {
    ui.scope(|ui| {
        let w = &mut ui.visuals_mut().widgets;
        match kind {
            Kind::Normal => {}
            Kind::Primary => {
                w.inactive.weak_bg_fill = p.accent_subtle;
                w.inactive.bg_stroke = Stroke::new(1.0, p.accent_border);
                w.inactive.fg_stroke = Stroke::new(1.0, p.accent_text);
                w.hovered.bg_stroke = Stroke::new(1.0, p.accent);
            }
            Kind::Danger => {
                w.inactive.weak_bg_fill = p.danger_subtle;
                w.inactive.bg_stroke = Stroke::new(1.0, p.danger);
                w.inactive.fg_stroke = Stroke::new(1.0, p.danger_text);
                for s in [&mut w.hovered, &mut w.active] {
                    s.weak_bg_fill = p.danger_strong;
                    s.bg_stroke = Stroke::new(1.0, p.danger);
                    s.fg_stroke = Stroke::new(1.0, p.danger_text);
                }
            }
            Kind::Ghost => {
                w.inactive.bg_stroke = Stroke::NONE;
                w.inactive.fg_stroke = Stroke::new(1.0, p.muted);
                for s in [&mut w.hovered, &mut w.active] {
                    s.weak_bg_fill = p.accent_hover;
                    s.bg_stroke = Stroke::NONE;
                }
            }
        }
        ui.add_enabled(enabled, egui::Button::new(text))
    })
    .inner
}

/// 웹 `.ui-section-head` 다.
pub fn section_head(ui: &mut Ui, p: &Palette, text: &str) {
    ui.label(RichText::new(text).size(FS_SM).color(p.muted));
}

/// 고정 폭 이름 칸과 입력 칸 한 줄이다. 이름이 한 세로줄에 선다.
pub fn field<R>(ui: &mut Ui, p: &Palette, label: &str, width: f32, add: impl FnOnce(&mut Ui) -> R) -> R {
    ui.horizontal(|ui| {
        ui.allocate_ui_with_layout(
            Vec2::new(width, BTN_H),
            Layout::left_to_right(Align::Center),
            |ui| {
                ui.set_min_width(width);
                ui.label(RichText::new(label).color(p.text));
            },
        );
        add(ui)
    })
    .inner
}

/// 패널 머리의 탭이다 (웹 `.ui-panel-tab`). 활성은 밑줄 강조 띠다.
pub fn panel_tab(ui: &mut Ui, p: &Palette, label: &str, active: bool) -> Response {
    let font = FontId::proportional(FS_SM);
    let galley = ui.painter().layout_no_wrap(label.to_owned(), font, p.muted);
    let size = Vec2::new(galley.size().x + SP_6 * 2.0, PANEL_HEAD_H);
    let (rect, resp) = ui.allocate_exact_size(size, Sense::click());
    let (fill, fg) = if active {
        (p.accent_active, p.bright)
    } else if resp.hovered() {
        (p.accent_hover, p.accent_text)
    } else {
        (Color32::TRANSPARENT, p.muted)
    };
    let painter = ui.painter();
    painter.rect_filled(rect, 0.0, fill);
    if active {
        let bar = egui::Rect::from_min_max(
            egui::pos2(rect.min.x, rect.max.y - MARK_W),
            rect.max,
        );
        painter.rect_filled(bar, 0.0, p.accent);
    }
    painter.galley(rect.center() - galley.size() / 2.0, galley, fg);
    resp
}

/// 여러 값 중 하나를 고르는 붙은 단추 줄이다 (웹 `.ui-segment`).
pub fn segment<T: PartialEq + Copy>(ui: &mut Ui, p: &Palette, value: &mut T, options: &[(T, &str)]) {
    ui.scope(|ui| {
        ui.spacing_mut().item_spacing.x = 0.0;
        let last = options.len().saturating_sub(1);
        for (i, (opt, label)) in options.iter().enumerate() {
            let on = *value == *opt;
            let r = RADIUS_SM;
            let radius = CornerRadius {
                nw: if i == 0 { r } else { 0 },
                sw: if i == 0 { r } else { 0 },
                ne: if i == last { r } else { 0 },
                se: if i == last { r } else { 0 },
            };
            let mut b = egui::Button::new(RichText::new(*label).color(if on { p.bright } else { p.muted }))
                .corner_radius(radius);
            if on {
                b = b.fill(p.accent_active).stroke(Stroke::new(1.0, p.accent_border));
            }
            if ui.add(b).clicked() {
                *value = *opt;
            }
        }
    });
}

/// 패널 머리 한 줄이다 (웹 `.ui-panel-head`). 아래에 가는 선이 있다.
pub fn panel_head<R>(ui: &mut Ui, p: &Palette, add: impl FnOnce(&mut Ui) -> R) -> R {
    let width = ui.available_width();
    let r = ui
        .allocate_ui_with_layout(
            Vec2::new(width, PANEL_HEAD_H),
            Layout::left_to_right(Align::Center),
            |ui| {
                ui.set_min_size(Vec2::new(width, PANEL_HEAD_H));
                ui.spacing_mut().item_spacing.x = 0.0;
                add(ui)
            },
        )
        .inner;
    let y = ui.min_rect().bottom();
    let x = ui.max_rect().x_range();
    ui.painter().hline(x, y, Stroke::new(1.0, p.border));
    r
}

/// 터미널 모양의 면이다. 명령 미리보기·서버 콘솔이 앉는다.
pub fn terminal_frame(p: &Palette) -> egui::Frame {
    egui::Frame::new()
        .fill(p.term_bg)
        .stroke(Stroke::new(1.0, p.border))
        .corner_radius(CornerRadius::same(RADIUS_TILE))
        .inner_margin(Margin::symmetric(SP_6 as i8, SP_4 as i8))
}

/// 런처 스킨의 모서리다. 웹 토큰보다 둥근 것은 런처의 장난감 같은 손맛을 위해서다 (I-11).
const RADIUS_SKIN: u8 = 12;
const RADIUS_TILE: u8 = 10;
pub const BIG_BTN_H: f32 = 52.0;
pub const CHIP_H: f32 = 34.0;
pub const TILE_H: f32 = 68.0;
pub const TILE_ART: f32 = 32.0;
pub const BIG_ART: f32 = 28.0;
const BIG_FILL_A: f32 = 0.16;
/// 눌리는 단추 아래쪽의 그늘 두께다.
const PRESS_SHADE: f32 = 3.0;
/// 단추 그늘의 알파다. 밝은 바탕에서는 옅게 둔다.
const PRESS_SHADE_A: [u8; 2] = [64, 20];
const SWITCH_W: f32 = 30.0;
const SWITCH_H: f32 = 18.0;
const KNOB_INSET: f32 = 3.0;
/// 배너의 점무늬 간격·반지름·알파다.
const DOT_STEP: f32 = 12.0;
const DOT_R: f32 = 0.8;
const DOT_A: f32 = 0.10;
/// 배너 아래 물결 띠의 높이·칸 폭·알파 두 단이다.
pub const WATER_H: f32 = 8.0;
const WATER_CELL: f32 = 18.0;
const WATER_A: [f32; 2] = [0.35, 0.18];

fn press_shade(painter: &egui::Painter, p: &Palette, rect: egui::Rect, radius: u8) {
    let shade = egui::Rect::from_min_max(egui::pos2(rect.min.x, rect.max.y - PRESS_SHADE), rect.max);
    painter.rect_filled(
        shade,
        CornerRadius { nw: 0, ne: 0, sw: radius, se: radius },
        Color32::from_black_alpha(PRESS_SHADE_A[usize::from(!p.dark)]),
    );
}

/// 홈의 큰 주 단추다. 그림과 이름이 함께 선다.
pub fn big_button(ui: &mut Ui, p: &Palette, art: Option<egui::Image<'_>>, label: &str, enabled: bool) -> Response {
    let size = Vec2::new(ui.available_width(), BIG_BTN_H);
    let sense = if enabled { Sense::click() } else { Sense::hover() };
    let (rect, resp) = ui.allocate_exact_size(size, sense);
    let hot = enabled && resp.hovered();
    let fill = alpha(p.accent, if hot { BIG_FILL_A + ACCENT_HOVER_A } else { BIG_FILL_A });
    let stroke = if enabled { p.accent } else { p.border };
    let painter = ui.painter();
    painter.rect(rect, RADIUS_SKIN, fill, Stroke::new(1.0, stroke), egui::StrokeKind::Inside);
    press_shade(painter, p, rect.shrink(1.0), RADIUS_SKIN);
    let font = FontId::proportional(FS_XL - 2.0);
    let color = if enabled { p.bright } else { p.hint };
    let galley = painter.layout_no_wrap(label.to_owned(), font, color);
    let art_w = if art.is_some() { BIG_ART + SP_4 } else { 0.0 };
    let start = rect.center().x - (art_w + galley.size().x) / 2.0;
    if let Some(img) = art {
        let r = egui::Rect::from_center_size(egui::pos2(start + BIG_ART / 2.0, rect.center().y), Vec2::splat(BIG_ART));
        img.paint_at(ui, r);
    }
    ui.painter().galley(egui::pos2(start + art_w, rect.center().y - galley.size().y / 2.0), galley, color);
    resp
}

/// 홈의 작은 둥근 단추다.
pub fn chip(ui: &mut Ui, p: &Palette, label: &str, width: f32) -> Response {
    let (rect, resp) = ui.allocate_exact_size(Vec2::new(width, CHIP_H), Sense::click());
    let (fill, stroke, fg) = if resp.hovered() {
        (p.accent_active, p.accent_border, p.accent_text)
    } else {
        (Color32::TRANSPARENT, p.border, p.text)
    };
    let painter = ui.painter();
    painter.rect(rect, RADIUS_TILE, fill, Stroke::new(1.0, stroke), egui::StrokeKind::Inside);
    press_shade(painter, p, rect.shrink(1.0), RADIUS_TILE);
    painter.text(rect.center(), egui::Align2::CENTER_CENTER, label, FontId::proportional(FS_MD), fg);
    resp
}

/// 도구 타일이다. 그림이 있으면 그림 아래에 이름, 없으면 이름만 가운데에 선다.
pub fn tile(ui: &mut Ui, p: &Palette, art: Option<egui::Image<'_>>, name: &str, width: f32) -> Response {
    let (rect, resp) = ui.allocate_exact_size(Vec2::new(width, TILE_H), Sense::click());
    let hot = resp.hovered();
    let (fill, stroke) = if hot { (p.accent_hover, p.accent_border) } else { (p.side, p.border) };
    ui.painter().rect(rect, RADIUS_TILE, fill, Stroke::new(1.0, stroke), egui::StrokeKind::Inside);
    press_shade(ui.painter(), p, rect.shrink(1.0), RADIUS_TILE);
    let color = if hot { p.accent_text } else { p.text };
    let font = FontId::proportional(FS_SM);
    match art {
        Some(img) => {
            let r = egui::Rect::from_center_size(
                egui::pos2(rect.center().x, rect.min.y + SP_4 + TILE_ART / 2.0),
                Vec2::splat(TILE_ART),
            );
            img.paint_at(ui, r);
            ui.painter().text(
                egui::pos2(rect.center().x, rect.max.y - SP_6),
                egui::Align2::CENTER_CENTER,
                name,
                font,
                color,
            );
        }
        None => {
            let galley = ui.painter().layout(name.to_owned(), FontId::proportional(FS_MD), color, rect.width() - SP_4);
            let pos = rect.center() - galley.size() / 2.0;
            ui.painter().galley(pos, galley, color);
        }
    }
    resp
}

/// 웹 `.ui-switch` 와 같은 켜고 끄기 단추다.
pub fn switch(ui: &mut Ui, p: &Palette, on: &mut bool, label: &str) -> Response {
    let galley = ui.painter().layout_no_wrap(label.to_owned(), FontId::proportional(FS_SM + 0.5), p.muted);
    let size = Vec2::new(SWITCH_W + SP_4 + galley.size().x, SWITCH_H.max(galley.size().y));
    let (rect, mut resp) = ui.allocate_exact_size(size, Sense::click());
    if resp.clicked() {
        *on = !*on;
        resp.mark_changed();
    }
    let track = egui::Rect::from_min_size(egui::pos2(rect.min.x, rect.center().y - SWITCH_H / 2.0), Vec2::new(SWITCH_W, SWITCH_H));
    let (fill, stroke, knob) = if *on {
        (p.accent_subtle, p.accent, p.accent)
    } else if resp.hovered() {
        (p.bg, p.accent, p.hint)
    } else {
        (p.bg, p.border, p.hint)
    };
    let painter = ui.painter();
    painter.rect(track, SWITCH_H / 2.0, fill, Stroke::new(1.0, stroke), egui::StrokeKind::Inside);
    let r = SWITCH_H / 2.0 - KNOB_INSET;
    let x = if *on { track.max.x - KNOB_INSET - r } else { track.min.x + KNOB_INSET + r };
    painter.circle_filled(egui::pos2(x, track.center().y), r, knob);
    painter.galley(
        egui::pos2(track.max.x + SP_4, rect.center().y - galley.size().y / 2.0),
        galley,
        p.muted,
    );
    resp
}

/// 배너 바탕의 점무늬와 아래 물결 띠다.
pub fn paint_banner(ui: &Ui, p: &Palette, rect: egui::Rect) {
    let painter = ui.painter();
    painter.rect_filled(rect, 0.0, p.side);
    let dot = alpha(p.bright, DOT_A);
    let mut y = rect.min.y + DOT_STEP / 2.0;
    while y < rect.max.y - WATER_H {
        let mut x = rect.min.x + DOT_STEP / 2.0;
        while x < rect.max.x {
            painter.circle_filled(egui::pos2(x, y), DOT_R, dot);
            x += DOT_STEP;
        }
        y += DOT_STEP;
    }
    let mut x = rect.min.x;
    let mut i = 0;
    while x < rect.max.x {
        let cell = egui::Rect::from_min_max(
            egui::pos2(x, rect.max.y - WATER_H),
            egui::pos2((x + WATER_CELL).min(rect.max.x), rect.max.y),
        );
        painter.rect_filled(cell, 0.0, alpha(p.accent, WATER_A[i % 2]));
        x += WATER_CELL;
        i += 1;
    }
}

/// 둥근 판 표시 알약이다 (`v1.3.7`). 자리를 차지하지 않고 `top_right` 에 겹쳐 그린다.
pub fn pill(ui: &mut Ui, p: &Palette, text: &str, top_right: egui::Pos2) -> Response {
    let galley = ui.painter().layout_no_wrap(text.to_owned(), FontId::monospace(FS_SM - 1.0), p.hint);
    let size = galley.size() + Vec2::new(SP_4 * 2.0, SP_1 * 2.0);
    let rect = egui::Rect::from_min_size(egui::pos2(top_right.x - size.x, top_right.y), size);
    let resp = ui.interact(rect, ui.scope_id().with(text), Sense::click());
    let stroke = if resp.hovered() { p.accent_border } else { p.border };
    ui.painter().rect(rect, rect.height() / 2.0, p.bg, Stroke::new(1.0, stroke), egui::StrokeKind::Inside);
    ui.painter().galley(rect.min + Vec2::new(SP_4, SP_1), galley, p.hint);
    resp
}

/// 확인 창의 상자다 (웹 `.ui-modal-box`, 런처 스킨의 둥근 모서리).
pub fn modal_frame(p: &Palette) -> egui::Frame {
    egui::Frame::new()
        .fill(p.bg)
        .stroke(Stroke::new(1.0, p.border_strong))
        .corner_radius(CornerRadius::same(RADIUS_SKIN))
        .shadow(visuals_of(p).window_shadow)
        .inner_margin(Margin::same(SP_7 as i8))
}

#[cfg(test)]
#[path = "tests/style.rs"]
mod tests;
