use crate::discord_credentials;

fn key(project: &str, account: &str) -> Result<String, String> {
    let id = account.as_bytes();
    if project.len() != 20 || !project.bytes().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit())
        || id.len() != 36 || !id.iter().enumerate().all(|(index, byte)| {
            if [8, 13, 18, 23].contains(&index) { *byte == b'-' } else { byte.is_ascii_hexdigit() }
        })
    {
        return Err("Invalid Elsewhere account identifier.".into());
    }
    Ok(format!("elsewhere-account-{project}-{account}"))
}

#[tauri::command]
pub fn remember_elsewhere_account(window: tauri::WebviewWindow, project: &str, account: &str, refresh_token: &str) -> Result<(), String> {
    discord_credentials::require_main(&window)?;
    if refresh_token.is_empty() || refresh_token.len() > 1024 || refresh_token.contains(char::is_whitespace) {
        return Err("Invalid Elsewhere credential.".into());
    }
    discord_credentials::save(&key(project, account)?, refresh_token)
}

#[tauri::command]
pub fn read_elsewhere_account(window: tauri::WebviewWindow, project: &str, account: &str) -> Result<Option<String>, String> {
    discord_credentials::require_main(&window)?;
    discord_credentials::read(&key(project, account)?)
}

#[tauri::command]
pub fn forget_elsewhere_account(window: tauri::WebviewWindow, project: &str, account: &str) -> Result<(), String> {
    discord_credentials::require_main(&window)?;
    discord_credentials::forget(&key(project, account)?)
}

// "Remember my password": the sign-in email and password, kept only in the OS credential vault
// (Windows Credential Manager / macOS Keychain). One saved sign-in per Elsewhere project.
#[derive(serde::Serialize, serde::Deserialize)]
pub struct SavedSignIn {
    email: String,
    password: String,
}

fn password_key(project: &str) -> Result<String, String> {
    if project.len() != 20 || !project.bytes().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit()) {
        return Err("Invalid Elsewhere project identifier.".into());
    }
    Ok(format!("elsewhere-password-{project}"))
}

#[tauri::command]
pub fn remember_elsewhere_password(window: tauri::WebviewWindow, project: &str, email: &str, password: &str) -> Result<(), String> {
    discord_credentials::require_main(&window)?;
    if email.is_empty() || email.len() > 254 || !email.contains('@') || password.is_empty() || password.len() > 72 {
        return Err("Invalid sign-in details.".into());
    }
    let saved = serde_json::to_string(&SavedSignIn { email: email.into(), password: password.into() })
        .map_err(|_| "Could not save the password.".to_string())?;
    discord_credentials::save(&password_key(project)?, &saved)
}

#[tauri::command]
pub fn read_elsewhere_password(window: tauri::WebviewWindow, project: &str) -> Result<Option<SavedSignIn>, String> {
    discord_credentials::require_main(&window)?;
    Ok(discord_credentials::read(&password_key(project)?)?.and_then(|raw| serde_json::from_str(&raw).ok()))
}

#[tauri::command]
pub fn forget_elsewhere_password(window: tauri::WebviewWindow, project: &str) -> Result<(), String> {
    discord_credentials::require_main(&window)?;
    discord_credentials::forget(&password_key(project)?)
}
