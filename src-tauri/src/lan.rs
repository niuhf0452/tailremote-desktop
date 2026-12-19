use url::Url;

const DEFAULT_LAN_PORT: u16 = 7444;

/// Turn a pasted TailRemote Direct Network URL, `host:port`, or bare LAN IP
/// into a normalized `http://` URL. Query string (including `token`) is kept.
pub fn normalize_lan_url(raw: &str) -> Result<Url, String> {
    let raw = raw.trim();
    if raw.is_empty() {
        return Err("i18n:empty_address".into());
    }

    let candidate = if raw.starts_with("http://") || raw.starts_with("https://") {
        raw.to_string()
    } else if raw.contains("://") {
        return Err("i18n:unsupported_scheme".into());
    } else {
        format!("http://{raw}")
    };

    let mut parsed = Url::parse(&candidate).map_err(|_| "i18n:invalid_address".to_string())?;
    match parsed.scheme() {
        "http" | "https" => {}
        _ => return Err("i18n:unsupported_scheme".into()),
    }

    if parsed.host_str().map(str::is_empty).unwrap_or(true) {
        return Err("i18n:missing_host".into());
    }

    if parsed.port().is_none() && parsed.scheme() == "http" {
        parsed
            .set_port(Some(DEFAULT_LAN_PORT))
            .map_err(|()| "i18n:set_port".to_string())?;
    }

    Ok(parsed)
}

#[cfg(test)]
mod tests {
    use super::normalize_lan_url;

    #[test]
    fn defaults_bare_ip_to_http_7444() {
        let url = normalize_lan_url("192.168.1.20").unwrap();
        assert_eq!(url.as_str(), "http://192.168.1.20:7444/");
    }

    #[test]
    fn keeps_pasted_url_token() {
        let url = normalize_lan_url("http://10.0.0.8:7444/?token=abc").unwrap();
        assert_eq!(url.as_str(), "http://10.0.0.8:7444/?token=abc");
    }

    #[test]
    fn rejects_non_http_schemes() {
        assert!(normalize_lan_url("file:///tmp").is_err());
    }
}
