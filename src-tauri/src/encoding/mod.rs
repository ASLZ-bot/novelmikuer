use std::fs::File;
use std::io::Read;
use std::path::Path;

use chardetng::{EncodingDetector, Iso2022JpDetection, Utf8Detection};
use encoding_rs::Encoding;

use crate::error::{AppError, AppResult};

/// 检测字节流编码并解码为 UTF-8 字符串
pub fn decode_bytes(bytes: &[u8]) -> (String, &'static str) {
    if bytes.is_empty() {
        return (String::new(), "utf-8");
    }

    // 1. 优先检测常见 BOM 标记
    if bytes.starts_with(b"\xef\xbb\xbf") {
        let (cow, _, _) = encoding_rs::UTF_8.decode(&bytes[3..]);
        return (cow.into_owned(), "utf-8-bom");
    }
    if bytes.starts_with(b"\xff\xfe") {
        let (cow, _, _) = encoding_rs::UTF_16LE.decode(&bytes[2..]);
        return (cow.into_owned(), "utf-16le");
    }
    if bytes.starts_with(b"\xfe\xff") {
        let (cow, _, _) = encoding_rs::UTF_16BE.decode(&bytes[2..]);
        return (cow.into_owned(), "utf-16be");
    }

    // 2. 尝试无 BOM 快速 UTF-8 校验
    if let Ok(valid_utf8) = std::str::from_utf8(bytes) {
        return (valid_utf8.to_string(), "utf-8");
    }

    // 3. 使用 Mozilla chardetng 进行工业级 CJK 编码推断（高准度识别 GBK/GB18030/Big5）
    let mut detector = EncodingDetector::new(Iso2022JpDetection::Deny);
    detector.feed(bytes, true);
    let encoding: &'static Encoding = detector.guess(None, Utf8Detection::Allow);

    let (cow, _, malformed) = encoding.decode(bytes);
    if malformed {
        // 如果依然存在解析损耗，回退至 GB18030（GBK 的全量超集）
        let (gb_cow, _, _) = encoding_rs::GB18030.decode(bytes);
        (gb_cow.into_owned(), "gb18030")
    } else {
        (cow.into_owned(), encoding.name())
    }
}

/// 读取本地小说文件并自动转码为标准 UTF-8 字符串
pub fn read_novel_file<P: AsRef<Path>>(path: P) -> AppResult<(String, &'static str)> {
    let path_ref = path.as_ref();
    let mut file = File::open(path_ref).map_err(AppError::Io)?;
    let mut buffer = Vec::new();
    file.read_to_end(&mut buffer).map_err(AppError::Io)?;

    let (content, encoding_name) = decode_bytes(&buffer);
    Ok((content, encoding_name))
}

/// 快速预检测文件编码类型（读取首部 8KB 样本进行无损推断）
pub fn quick_detect_encoding<P: AsRef<Path>>(path: P) -> String {
    if let Ok(mut file) = File::open(path) {
        let mut buffer = [0u8; 8192];
        if let Ok(n) = file.read(&mut buffer) {
            let (_, encoding_name) = decode_bytes(&buffer[..n]);
            return encoding_name.to_uppercase();
        }
    }
    "UTF-8".into()
}

/// 将文本写入目标文件（统一采用 UTF-8 编码落地）
pub fn write_novel_file<P: AsRef<Path>>(path: P, content: &str) -> AppResult<()> {
    let path_ref = path.as_ref();
    if let Some(parent) = path_ref.parent() {
        if !parent.exists() {
            std::fs::create_dir_all(parent).map_err(AppError::Io)?;
        }
    }
    std::fs::write(path_ref, content.as_bytes()).map_err(AppError::Io)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_utf8_detection() {
        let sample = "第一章 序幕：群号 867837567".as_bytes();
        let (text, enc) = decode_bytes(sample);
        assert_eq!(enc, "utf-8");
        assert_eq!(text, "第一章 序幕：群号 867837567");
    }

    #[test]
    fn test_gbk_detection() {
        let (gbk_bytes, _, _) =
            encoding_rs::GBK.encode("西尔莎压根就没理她，只是打量着手掌心的羽毛。");
        let (text, enc) = decode_bytes(&gbk_bytes);
        assert!(enc.to_lowercase().contains("gb") || enc == "windows-936");
        assert_eq!(text, "西尔莎压根就没理她，只是打量着手掌心的羽毛。");
    }

    #[test]
    fn test_utf8_bom() {
        let mut sample = vec![0xef, 0xbb, 0xbf];
        sample.extend_from_slice("带BOM测试".as_bytes());
        let (text, enc) = decode_bytes(&sample);
        assert_eq!(enc, "utf-8-bom");
        assert_eq!(text, "带BOM测试");
    }
}
