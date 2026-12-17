//! Pictures for Snap: read the desktop wallpaper, read text from the clipboard and put a
//! finished picture on it, and save a picture where the person picks in the Save dialog.
//!
//! The clipboard goes through the shell because the webviews differ: WKWebView on macOS
//! may show its own Paste button or refuse a read that a click asked for.
//!
//! The page never names a path. It gets the wallpaper's bytes, and it hands over the
//! picture's bytes for a file the person chose in the dialog.

use std::path::{Path, PathBuf};
use std::process::Command;

use base64::Engine;
use serde::Serialize;
use tauri::AppHandle;
use tauri_plugin_clipboard_manager::ClipboardExt;
use tauri_plugin_dialog::DialogExt;

/// Wallpapers bigger than this are refused, so a huge file cannot freeze the page.
const MAX_BYTES: u64 = 48 * 1024 * 1024;

#[derive(Serialize)]
pub struct Wallpaper {
    pub name: String,
    pub mime: String,
    pub base64: String,
}

/// The desktop wallpaper's file, read and encoded for the page.
pub fn wallpaper() -> Result<Wallpaper, String> {
    let path = wallpaper_path()?;
    let size = std::fs::metadata(&path)
        .map_err(|_| "The wallpaper file could not be opened.".to_string())?
        .len();
    if size > MAX_BYTES {
        return Err("The wallpaper file is too large to use.".into());
    }
    let bytes =
        std::fs::read(&path).map_err(|_| "The wallpaper file could not be read.".to_string())?;
    let mime = mime_for(&path, &bytes)
        .ok_or_else(|| "The wallpaper is in a format Snap cannot show.".to_string())?;
    let name = path
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_else(|| "wallpaper".into());
    Ok(Wallpaper {
        name,
        mime: mime.into(),
        base64: base64::engine::general_purpose::STANDARD.encode(bytes),
    })
}

/// Ask where to save the picture, then write it there. `None` when the person cancels.
pub async fn save(app: AppHandle, name: String, base64: String) -> Result<Option<String>, String> {
    let ext = Path::new(&name)
        .extension()
        .and_then(|e| e.to_str())
        .map(str::to_ascii_lowercase)
        .filter(|e| e == "png" || e == "svg")
        .ok_or_else(|| "Snap saves PNG or SVG pictures only.".to_string())?;
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(base64)
        .map_err(|_| "The picture could not be read.".to_string())?;
    let (tx, rx) = tokio::sync::oneshot::channel();
    app.dialog()
        .file()
        .set_title("Save picture")
        .set_file_name(&name)
        .add_filter(ext.to_uppercase(), &[ext.as_str()])
        .save_file(move |chosen| {
            let _ = tx.send(chosen);
        });
    let Some(chosen) = rx.await.ok().flatten() else {
        return Ok(None);
    };
    let path = chosen
        .into_path()
        .map_err(|_| "That place cannot be saved to.".to_string())?;
    write_replacing(&path, &bytes).map_err(|e| format!("The picture could not be saved: {e}"))?;
    Ok(Some(path.to_string_lossy().into_owned()))
}

/// The clipboard's text, or an empty string when it holds none.
pub fn clipboard_text(app: &AppHandle) -> String {
    app.clipboard().read_text().unwrap_or_default()
}

/// Put a PNG on the clipboard as a picture.
pub fn copy_png(app: &AppHandle, base64: &str) -> Result<(), String> {
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(base64)
        .map_err(|_| "The picture could not be read.".to_string())?;
    let image = tauri::image::Image::from_bytes(&bytes)
        .map_err(|_| "The picture could not be read.".to_string())?;
    app.clipboard()
        .write_image(&image)
        .map_err(|e| format!("The picture could not be copied: {e}"))
}

/// Write beside the destination first and move it into place, so a failed write leaves a
/// file being replaced as it was.
fn write_replacing(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    let name = path
        .file_name()
        .map(|n| n.to_string_lossy())
        .unwrap_or_default();
    let part = path.with_file_name(format!(".{name}.snap-part"));
    let result = std::fs::write(&part, bytes).and_then(|()| std::fs::rename(&part, path));
    if result.is_err() {
        let _ = std::fs::remove_file(&part);
    }
    result
}

fn wallpaper_path() -> Result<PathBuf, String> {
    let path = if cfg!(target_os = "macos") {
        macos()
    } else if cfg!(target_os = "windows") {
        windows()
    } else {
        linux()
    }
    .ok_or_else(|| "Snap could not find your wallpaper on this computer.".to_string())?;
    if path.is_file() {
        Ok(path)
    } else {
        Err("Your wallpaper is not a single picture file (it may be a slideshow or a dynamic wallpaper).".into())
    }
}

fn output(cmd: &mut Command) -> Option<String> {
    let out = cmd.output().ok()?;
    out.status
        .success()
        .then(|| String::from_utf8_lossy(&out.stdout).into_owned())
}

/// AppKit through JavaScript for Automation: the main screen's wallpaper, with no
/// permission prompt, because it asks AppKit and not another app.
fn macos() -> Option<PathBuf> {
    let script = "ObjC.import('AppKit');\
        $.NSWorkspace.sharedWorkspace.desktopImageURLForScreen($.NSScreen.mainScreen).path.js";
    let out = output(Command::new("osascript").args(["-l", "JavaScript", "-e", script]))?;
    non_empty(out.trim()).map(PathBuf::from)
}

/// The registry names the file the person picked; Windows also keeps its own copy,
/// which is there even when the original has moved.
fn windows() -> Option<PathBuf> {
    let named = output(Command::new("reg").args([
        "query",
        r"HKCU\Control Panel\Desktop",
        "/v",
        "WallPaper",
    ]))
    .and_then(|o| parse_reg(&o))
    .map(PathBuf::from)
    .filter(|p| p.is_file());
    named.or_else(|| {
        let appdata = std::env::var_os("APPDATA")?;
        let copy = PathBuf::from(appdata).join(r"Microsoft\Windows\Themes\TranscodedWallpaper");
        copy.is_file().then_some(copy)
    })
}

/// GNOME and the desktops built on it; the dark picture when the dark style is on.
fn linux() -> Option<PathBuf> {
    let get = |key: &str| {
        output(Command::new("gsettings").args(["get", "org.gnome.desktop.background", key]))
    };
    let dark = output(Command::new("gsettings").args([
        "get",
        "org.gnome.desktop.interface",
        "color-scheme",
    ]))
    .is_some_and(|s| s.contains("dark"));
    let keys: &[&str] = if dark {
        &["picture-uri-dark", "picture-uri"]
    } else {
        &["picture-uri"]
    };
    keys.iter()
        .filter_map(|k| get(k).and_then(|o| parse_gsettings(&o)))
        .map(PathBuf::from)
        .find(|p| p.is_file())
}

fn non_empty(s: &str) -> Option<&str> {
    (!s.is_empty()).then_some(s)
}

/// The value of a `reg query` line such as `    WallPaper    REG_SZ    C:\pic.jpg`.
fn parse_reg(out: &str) -> Option<String> {
    out.lines().find_map(|line| {
        let (_, rest) = line.split_once("REG_SZ")?;
        non_empty(rest.trim()).map(str::to_string)
    })
}

/// `'file:///home/me/Pictures/a%20b.jpg'` becomes `/home/me/Pictures/a b.jpg`. GLib quotes
/// with `"` instead when the value holds an apostrophe.
fn parse_gsettings(out: &str) -> Option<String> {
    let value = out.trim().trim_matches(|c| c == '\'' || c == '"');
    let path = value.strip_prefix("file://").unwrap_or(value);
    non_empty(path).map(percent_decode)
}

fn percent_decode(s: &str) -> String {
    let bytes = s.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let Some(b) = std::str::from_utf8(&bytes[i + 1..i + 3])
                .ok()
                .and_then(|h| u8::from_str_radix(h, 16).ok())
            {
                out.push(b);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// The picture type, from the file's first bytes, then its extension. Windows' own copy
/// has no extension, so the bytes come first.
fn mime_for(path: &Path, bytes: &[u8]) -> Option<&'static str> {
    let sniffed = if bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
        Some("image/jpeg")
    } else if bytes.starts_with(b"\x89PNG") {
        Some("image/png")
    } else if bytes.len() > 12 && &bytes[..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        Some("image/webp")
    } else if bytes.starts_with(b"GIF8") {
        Some("image/gif")
    } else if bytes.starts_with(b"BM") {
        Some("image/bmp")
    } else if bytes.len() > 12 && &bytes[4..8] == b"ftyp" {
        match &bytes[8..12] {
            b"heic" | b"heix" | b"mif1" | b"msf1" => Some("image/heic"),
            b"avif" => Some("image/avif"),
            _ => None,
        }
    } else {
        None
    };
    sniffed.or_else(|| {
        let ext = path.extension()?.to_str()?.to_ascii_lowercase();
        Some(match ext.as_str() {
            "jpg" | "jpeg" => "image/jpeg",
            "png" => "image/png",
            "webp" => "image/webp",
            "heic" | "heif" => "image/heic",
            "avif" => "image/avif",
            "bmp" => "image/bmp",
            "gif" => "image/gif",
            _ => return None,
        })
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_registry_value() {
        let out = "\r\nHKEY_CURRENT_USER\\Control Panel\\Desktop\r\n    WallPaper    REG_SZ    C:\\Users\\me\\Pictures\\lake.jpg\r\n\r\n";
        assert_eq!(
            parse_reg(out).as_deref(),
            Some(r"C:\Users\me\Pictures\lake.jpg")
        );
        assert_eq!(parse_reg("    WallPaper    REG_SZ    \r\n"), None);
    }

    #[test]
    fn reads_the_gnome_uri() {
        assert_eq!(
            parse_gsettings("'file:///home/me/Pictures/a%20b.jpg'\n").as_deref(),
            Some("/home/me/Pictures/a b.jpg")
        );
        assert_eq!(parse_gsettings("''\n"), None);
        assert_eq!(
            parse_gsettings("\"file:///home/me/Pictures/Bob's.jpg\"\n").as_deref(),
            Some("/home/me/Pictures/Bob's.jpg")
        );
        assert_eq!(
            parse_gsettings("'/plain/path.png'").as_deref(),
            Some("/plain/path.png")
        );
        assert_eq!(percent_decode("100%"), "100%");
        assert_eq!(percent_decode("%zz"), "%zz");
    }

    #[test]
    fn replaces_a_file_whole() {
        let dir = std::env::temp_dir().join(format!("snap-save-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let file = dir.join("old pic.png");
        std::fs::write(&file, b"old").unwrap();
        write_replacing(&file, b"new picture").unwrap();
        assert_eq!(std::fs::read(&file).unwrap(), b"new picture");
        let left: Vec<_> = std::fs::read_dir(&dir).unwrap().collect();
        assert_eq!(left.len(), 1);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn tells_the_picture_type() {
        let p = Path::new("TranscodedWallpaper");
        assert_eq!(mime_for(p, &[0xFF, 0xD8, 0xFF, 0xE0]), Some("image/jpeg"));
        assert_eq!(mime_for(p, b"\x89PNG\r\n"), Some("image/png"));
        assert_eq!(mime_for(p, b"\0\0\0\x18ftypheic\0\0"), Some("image/heic"));
        assert_eq!(mime_for(Path::new("a.WEBP"), b"????"), Some("image/webp"));
        assert_eq!(mime_for(Path::new("a.txt"), b"hello"), None);
    }
}
