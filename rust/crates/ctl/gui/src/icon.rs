use eframe::egui::IconData;

const APP_ICON_PNG: &[u8] = include_bytes!("../assets/icon/otterminal.png");

pub fn app_icon() -> Option<IconData> {
    eframe::icon_data::from_png_bytes(APP_ICON_PNG).ok()
}

#[cfg(test)]
#[path = "tests/icon.rs"]
mod tests;
