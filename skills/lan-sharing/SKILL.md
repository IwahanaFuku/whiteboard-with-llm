---
name: whiteboard-lan-sharing
description: Open a Whiteboard with LLM board to other devices on the same home LAN (for example, drawing from a tablet) by adding a Windows Firewall rule for port 8787.
---

# Whiteboard: opening the board to your LAN

By default the board is used from the same PC (`http://localhost:8787/`).
Use this skill when the user wants to open the board from another device on
the same home network — typically a tablet with a pen.

The server already listens on all interfaces, so the only missing piece is
usually the Windows Firewall.

## Steps (Windows)

1. **Find the PC's LAN address.** `ipconfig` on the PC shows it (for
   example `192.168.10.6`). The board URL on other devices is
   `http://<that address>:8787/`.
2. **Add a firewall rule** in an *administrator* PowerShell or terminal:

   ```
   netsh advfirewall firewall add rule name="Whiteboard with LLM 8787" dir=in action=allow protocol=TCP localport=8787 profile=any
   ```

   Use `profile=any`: home networks often flip between the Private and
   Public profiles, and a `private`-only rule silently stops working when
   that happens (learned the hard way).
3. **Verify from the other device.** Open the board URL in its browser.
   If it times out, check that the device is on the same Wi-Fi network —
   a guest SSID or a different band with client isolation looks exactly
   like a firewall problem. (Also learned the hard way.)
4. **To close it again**, remove the rule:

   ```
   netsh advfirewall firewall delete rule name="Whiteboard with LLM 8787"
   ```

## Notes

- Keep this on a trusted home LAN only. Never enable it on public Wi-Fi.
- iPad/iPhone note: if the page times out even with the rule in place,
  check the device's Wi-Fi settings first (wrong network / isolation)
  before assuming an iOS permission problem.
