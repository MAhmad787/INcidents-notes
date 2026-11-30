---
title: WannaCry Ransomware
date: 2026-11-30
tags: ransomware, worm, eternalblue, smb, windows
summary: Sample report. A ransomware worm that spread over SMBv1 using EternalBlue (MS17-010), with a kill-switch domain check, AES/RSA file encryption and Bitcoin ransom payments.
---

# WannaCry Ransomware

> [!NOTE]
> This is a sample report that shows the site's formatting. Replace it with your own notes, or delete it.

## Overview

**WannaCry** (also called *WanaCrypt0r 2.0*) is a ransomware worm that started spreading on **12 May 2017**. It combines two parts:

1. A **worm component** (`mssecsvc.exe`) that scans for hosts with SMBv1 exposed on TCP `445` and exploits them with **EternalBlue** (MS17-010), often together with the **DoublePulsar** backdoor.
2. An **encryptor component** (`tasksche.exe`) that encrypts user files and shows the ransom UI `@WanaDecryptor@.exe`.

| Property      | Value                                     |
|---------------|-------------------------------------------|
| Family        | WannaCry / WanaCrypt0r                    |
| Type          | Ransomware + worm                         |
| Platform      | Windows (x86)                             |
| Propagation   | SMBv1, EternalBlue (MS17-010)             |
| Encryption    | AES-128-CBC per file, keys wrapped by RSA-2048 |
| File marker   | `.WNCRY` extension, `WANACRY!` header     |

## Kill switch

Before doing anything else, the worm tries to reach a hard-coded, unregistered domain. If the HTTP request **succeeds**, the malware exits. Registering this domain stopped the first wave.

- Kill-switch URL: hxxp://www.iuqerfsodp9ifjaposdfjhgosurijfaewrwergwea[.]com
- The same check written as a normal link, which still renders as text only: [kill switch](http://www.iuqerfsodp9ifjaposdfjhgosurijfaewrwergwea.com)

```c
// Simplified pseudo-code of the kill-switch check in mssecsvc.exe
int WinMain(...) {
    HINTERNET hNet = InternetOpenA(NULL, INTERNET_OPEN_TYPE_DIRECT, NULL, NULL, 0);
    HINTERNET hUrl = InternetOpenUrlA(hNet,
        "http://www.iuqerfsodp9ifjaposdfjhgosurijfaewrwergwea.com",
        NULL, 0, INTERNET_FLAG_NO_CACHE_WRITE | INTERNET_FLAG_RELOAD, 0);
    if (hUrl) {               // domain answered -> stop
        InternetCloseHandle(hUrl);
        InternetCloseHandle(hNet);
        return 0;
    }
    InternetCloseHandle(hNet);
    real_main();              // install service, spread, drop payload
    return 0;
}
```

## Execution flow

1. **Startup**
   - Runs the kill-switch check (see above).
   - If started without arguments, installs itself as the service `mssecsvc2.0` ("Microsoft Security Center (2.0) Service") with the argument `-m security`.
2. **Propagation (worm)**
   - Enumerates the local subnet (for example 192.168.1.0/24) and random public IPv4 addresses.
   - Connects to TCP `445` and sends the EternalBlue exploit, then uses DoublePulsar to run the payload.
3. **Payload drop**
   - Extracts the embedded resource `R` and writes `C:\Windows\tasksche.exe`.
   - The encryptor unpacks a password-protected ZIP resource (password `WNcry@2ol7`) that contains language files, Tor components and `u.wnry` (the decryptor UI).
4. **Encryption**
   - Generates a per-victim RSA-2048 key pair. Each file gets its own AES-128 key, which is encrypted with the victim public key.
   - Targets more than 170 file extensions and appends `.WNCRY`.
5. **Ransom**
   - Shows `@WanaDecryptor@.exe` and drops `@Please_Read_Me@.txt`.
   - Asks for $300 in Bitcoin, rising to $600 after 3 days.

### Commands run by the encryptor

```bat
attrib +h .
icacls . /grant Everyone:F /T /C /Q
vssadmin delete shadows /all /quiet
wmic shadowcopy delete
bcdedit /set {default} bootstatuspolicy ignoreallfailures
bcdedit /set {default} recoveryenabled no
wbadmin delete catalog -quiet
```

## Indicators of compromise

### File hashes (SHA-256)

| File | SHA-256 |
|------|---------|
| `mssecsvc.exe` (worm / dropper) | `24d004a104d4d54034dbcffc2a4b19a11f39008a575aa614ea04703480b1022c` |
| `tasksche.exe` (encryptor) | `ed01ebfbc9eb5bbea545af4d01bf5f1071661840480439c6e5babe8e080e41aa` |

### Network

- Kill-switch domain: `iuqerfsodp9ifjaposdfjhgosurijfaewrwergwea[.]com`
- Inbound and outbound scanning on TCP `445`
- Tor hidden services used by the decryptor:
  - `gx7ekbenv2riucmf.onion`
  - `57g7spgrzlojinas.onion`
  - `xxlvbrloxvriy2c5.onion`
  - `76jdd2ir2embyv47.onion`
  - `cwwnhwhlz52maqm7.onion`

### Bitcoin wallets

- `13AM4VW2dhxYgXeQepoHkHSQuy6NgaEb94`
- `12t9YDPgwueZ9NyMgw519p7AA8isjr6SMw`
- `115p7UMMngoj1pMvkpHijcRdfJNXj6LrLn`

### Host artifacts

- Service: `mssecsvc2.0`
- Files: `C:\Windows\mssecsvc.exe`, `C:\Windows\tasksche.exe`, `@Please_Read_Me@.txt`, `@WanaDecryptor@.exe`
- Registry: `HKLM\SOFTWARE\WanaCrypt0r\wd`
- Mutex: `MsWinZonesCacheCounterMutexA`

## Detection

```yara
rule WannaCry_Strings
{
    meta:
        description = "Strings found in WannaCry samples (revision notes)"
    strings:
        $s1 = "WANACRY!" ascii
        $s2 = "WNcry@2ol7" ascii
        $s3 = "tasksche.exe" ascii
        $s4 = "mssecsvc.exe" ascii
        $s5 = "iuqerfsodp9ifjaposdfjhgosurijfaewrwergwea" ascii
    condition:
        uint16(0) == 0x5A4D and 3 of them
}
```

## Mitigation

- [x] Apply **MS17-010** (and the out-of-band patches for XP / Server 2003).
- [x] Disable **SMBv1** and block TCP 445 at the network edge.
- [ ] Keep offline backups. Shadow copies are deleted by the malware.
- [ ] Do **not** block the kill-switch domain internally. Hosts that can reach it will stop running.

## Key takeaways

- Worm + ransomware in one sample made the spread extremely fast.
- A single unregistered domain acted as a global ~~off switch~~ kill switch.
- Payment-based decryption was unreliable. *Never assume paying restores data.*
