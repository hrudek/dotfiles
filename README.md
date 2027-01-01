# dotfiles

Dotfiles for NixOS, NixOS-WSL, Ubuntu, Ubuntu-WSL, Debian (including 64-bit
Raspberry Pi OS), Omarchy, and a minimal native Windows setup. `dotctl` detects
the platform and installs upstream Nix (with flakes enabled) alongside mise on
Linux; Windows uses Scoop and mise without Nix.

## Bootstrap

Install Git, clone this repository as `~/dotfiles`, then run `dotctl init`. It
links `dotctl` into `~/.local/bin` and applies the required system, dotfile,
tool, and integration configuration. Every machine gets the same setup; there
are no personal/work profiles (see [Git identities](#git-identities)).

### Ubuntu

```bash
sudo apt-get update
sudo apt-get install -y git
git clone https://github.com/hrudek/dotfiles.git ~/dotfiles
bash ~/dotfiles/dotctl init
```

Missing packages listed in `packages/ubuntu-essential.txt` are installed, along
with Docker Engine, Compose and Buildx (see [Docker](#docker)). Rex is
installed from Superlogical's signed APT repository (amd64/arm64, `preview`
suite): the signing key is `packages/rex-archive-keyring.gpg` and is checked
against its fingerprint, APT is pinned to Superlogical's `rex` (Debian ships an
unrelated package of that name), and unattended-upgrades includes the
repository. Hand-made `rex` APT files are replaced by the `dotctl-` ones. mise is
installed with its official installer when absent, and upstream Nix is installed
in multi-user daemon mode (or single-user when systemd is absent) with
`nix-command` and `flakes` enabled.
Bash is set as the default login shell (Fish and its configuration remain
installed for interactive use). Zoxide is installed as a system package, and
the managed Fish and Zsh configs activate its `z` command automatically in new
shell sessions.

### Debian and Raspberry Pi OS

Bootstrap exactly as on Ubuntu. Debian is detected from `ID=debian` in
`/etc/os-release`, which 64-bit Raspberry Pi OS also reports. It uses the same
`packages/ubuntu-essential.txt` and Docker's official Debian APT repository;
everything else matches bare-metal Ubuntu. 32-bit Raspberry Pi OS
(`ID=raspbian`) is not supported.

### Ubuntu-WSL

Bootstrap exactly as on Ubuntu. Ubuntu-WSL is detected from the Ubuntu
identity plus WSL runtime markers (`WSL_DISTRO_NAME`, `/run/WSL`, or WSL
interop); Docker containers on a WSL2 host count as plain Ubuntu. It adds only
what WSL needs on top of the Ubuntu setup:

- `packages/ubuntu-wsl.txt` (currently only `xclip`, which Pi and Doom use to
  read the Windows clipboard through WSLg)
- Bash as the default login shell (takes effect in the next WSL session; Fish
  and its configuration remain installed for interactive use)
- `packages/stow-ubuntu-wsl.txt` instead of the common selection, so desktop
  configs (i3, i3status, Polybar, Rofi, Flameshot, Ghostty) are not linked;
  previously linked ones are unstowed
- the Herdr PowerShell/Git Bash cwd integration on the Windows side (see below),
  which requires WSL interop (`powershell.exe`, `wslpath`)

Other NixOS-only machine settings (locale, `GH_HOST`, ...) are not replicated.

### Omarchy

```bash
git clone https://github.com/hrudek/dotfiles.git ~/dotfiles
bash ~/dotfiles/dotctl init
```

Only missing packages from `packages/omarchy-essential.txt` are installed with
Omarchy's package command. Bash is set as the user's default login shell (Fish
and its configuration remain installed for interactive use); the new shell takes
effect after logging out and back in. The existing system
`mise` is reused, and the shared mise declaration installs the complete
development toolset, including Pi. The Omarchy setup installs Ghostty and
applies the repository's Ghostty, Hyprland, and Omarchy shell configurations.
The shell configuration includes the custom workspace widget and top-bar
layout. The shell saves `~/.config/omarchy/shell.json` itself with atomic
writes (replacing a symlink with a regular file) and recreates it from its
defaults when it is missing, so it is not linked with Stow: `dotctl stow`
merges the managed keys from `packages/omarchy-shell.json` into it with `jq`
(the `bar` object is replaced as a whole, other keys such as `dock` stay as
the shell wrote them) and prints a diff when it overwrites changes made in the
shell; the shell hot-reloads the file. Carry bar changes made in the shell
over into `packages/omarchy-shell.json` to keep them. The plugin is copied into Omarchy's
plugin directory because Omarchy plugin validation rejects symlinks. The
Hyprland setup keeps Omarchy's Wayland services and shell while
replacing its bindings and look-and-feel with the converted i3 workflow. Zoxide is installed as a system package, and the managed Fish and
Zsh configs activate its `z` command automatically in new shell sessions.
X-oriented Stow packages such as i3, i3status, Polybar, Rofi, and Flameshot are
not selected. Before Stow runs, `dotctl` removes the superseded
stock Ghostty, Git, Herdr, Hyprland, mise, Neovim, and
Starship configuration paths; managed symlinks and Herdr state files are
preserved on subsequent runs.

The Omarchy system layer also compares energy settings before changing them:
`omarchy/power-settings.conf` declares the UPower policy (20% low, 7% critical,
5% automatic hibernation, `CriticalPowerAction=Hibernate`), and `dotctl` requests that
the screensaver be disabled. The sleep policy keeps a laptop on battery from
draining in s2idle: `omarchy/systemd/` holds logind and sleep drop-ins (lid
closed on battery → `suspend-then-hibernate`, hibernation after 30 minutes,
plain suspend on external power, `HibernateMode=shutdown`) and a
`system-sleep` hook, which are shown as a diff and installed into
`/etc/systemd/` after confirmation. The hook exists because the laptop wakes
from s2idle by itself, which makes systemd abandon `suspend-then-hibernate`;
any wake with the lid still closed on battery at least 10 minutes after the
first suspend hibernates instead. The `hypridle` user service
(`stow/hypr/.config/hypr/hypridle.conf`) runs `suspend-then-hibernate` after
15 idle minutes on battery and hibernates after 30 awake idle minutes, unless
Omarchy's stay-awake toggle is on. Each group of differences is displayed as
current → repository and requires confirmation; declining or running without
an interactive terminal preserves the existing settings. `--yes` accepts these
prompts, while `--dry-run` only displays differences without prompting or writing.
Matching settings cause no writes or service restarts. Confirmed UPower changes
use `sudo`, create a timestamped backup of `/etc/UPower/UPower.conf`, preserve
unrelated settings, and restart UPower. The screensaver setting uses Omarchy's
persistent toggle; the five-minute lock in the managed `shell.json` keys is
unchanged. Run `dotctl apply --only system` to compare/apply these settings;
they also run during `init`, full `apply`, and `update`. This confirmation
behavior is specific to these energy settings, not a change to Stow handling.

### NixOS

Git may be obtained temporarily before the declarative configuration has been
applied:

```bash
nix-shell -p git --run 'git clone https://github.com/hrudek/dotfiles.git ~/dotfiles'
bash ~/dotfiles/dotctl init
```

`init` writes `/etc/nixos/configuration.nix` as a small wrapper that imports
`~/dotfiles/nix/configuration.nix`, then runs `nixos-rebuild switch`. Relative
imports such as `./packages.nix` are still resolved from the repository config,
and the normal generated hardware file remains at
`/etc/nixos/hardware-configuration.nix`.

### NixOS-WSL

```bash
nix-shell -p git --run 'git clone https://github.com/hrudek/dotfiles.git ~/dotfiles'
bash ~/dotfiles/dotctl init
```

NixOS-WSL is detected from the NixOS identity plus the same WSL runtime
markers as Ubuntu-WSL. `init` writes `/etc/nixos/configuration.nix` as a wrapper that imports
`~/dotfiles/nix/configuration.wsl.nix`, then runs `nixos-rebuild switch`; no
`/etc/nixos` symlink is needed.

### Native Windows (Git Bash)

Install Git for Windows, then start Git Bash from the already open Windows
shell. This deliberately resolves Bash relative to the installed `git.exe`, so
a WSL `bash` cannot be selected accidentally.

From PowerShell:

```powershell
& (Join-Path (Split-Path (Split-Path (Get-Command git.exe).Source)) 'bin\bash.exe') --login -i
```

Or from Command Prompt (`cmd.exe`):

```bat
powershell -NoProfile -Command "$g=Split-Path (Split-Path (Get-Command git.exe).Source); & ($g + '\bin\bash.exe') --login -i"
```

The prompt is now running Git Bash. Verify that `uname -s` starts with `MINGW`
or `MSYS`, then clone into the Windows user profile explicitly and initialize
the repository:

```bash
uname -s
WINDOWS_HOME="$(cygpath -u "$USERPROFILE")"
cd "$WINDOWS_HOME"
git clone https://github.com/hrudek/dotfiles.git dotfiles
bash "$WINDOWS_HOME/dotfiles/dotctl" init
```

On native Windows, `dotctl` exports `HOME="$(cygpath -u "$USERPROFILE")"`
before resolving its configuration paths. This also gives child processes,
including integration tools, the same home. If the inherited `HOME` differs,
`dotctl` reports the home it uses. An explicit `XDG_CONFIG_HOME` is still
respected. Linux and WSL are unaffected.

On native Windows, `init`, `apply`, and `update` also check the persistent
Windows user variable `HOME` and set it to `USERPROFILE` if needed (not
system-wide). Any change is reported. `--dry-run` only previews this step;
read-only commands such as `doctor` never persist it. Sign out of Windows and
back in, or reboot, so new shells inherit the setting. Existing shells are
unchanged. No files are migrated from the old home; copy any needed SSH keys
or configuration yourself before switching.

Windows setup is user-local and does not request administrator rights. If Git
Bash is already running elevated, `dotctl` explicitly permits Scoop's
`-RunAsAdmin` mode while retaining the current user's default Scoop directory
under `%USERPROFILE%`. `dotctl` installs Scoop when absent, updates it, installs
mise through Scoop, installs native prerequisites such as GCC from
`packages/windows-scoop.txt`, and uses `windows/mise.toml` for the minimal
Windows toolset: Node.js, Neovim, Tree-sitter, ripgrep, fd, fzf, zoxide,
Lazygit, Pi, Claude Code, Codex, GitHub Copilot CLI, Antigravity CLI (`agy`), Grok CLI (`grok`), and Herdr. This
tool configuration is copied to mise's global user config so its shims resolve
the managed tools outside the repository as well. `dotctl` activates zoxide in
Git Bash and PowerShell, making its `z` navigation command available in new
shell sessions. The Windows mise environment selects Scoop's GCC toolchain for
native builds, including Tree-sitter parsers, instead of unavailable MSVC Build
Tools.

Windows does not use Stow or symlinks. The shared Agents, Pi, and Herdr trees are
copied into the corresponding directories below the user profile; Neovim is
copied to `%LOCALAPPDATA%/nvim`. Repository files overwrite older copies, while
unmanaged authentication and session files remain in place. The shared Herdr
configuration is copied unchanged. Bindings and scheduled commands belonging to
Linux-only plugins may therefore fail on Windows; only the Windows plugin list
in `packages/herdr-plugins-windows.txt` is installed.

Scoop installation can still be blocked by corporate PowerShell policy, proxy,
or application-control rules. In that case `dotctl` stops without attempting to
elevate privileges. `-RunAsAdmin` only acknowledges an already elevated shell;
it does not turn the user-local installation into a system-wide installation.

### PATH after bootstrap

`init` creates `~/.local/bin/dotctl`. On Linux this is a symlink; on Windows it
is a Git Bash launcher. Fish configuration in this repository adds that
directory automatically. For the current Bash/Zsh/Git Bash session, or if your
login profile does not already add it, run:

```bash
export PATH="$HOME/.local/bin:$PATH"
```

Then start a new shell or add that export to the machine's login profile.
`dotctl link` warns when the directory is not currently on `PATH`, and
`dotctl doctor` checks it. On Windows, `dotctl` activates mise in both Git Bash
and the current user's Windows PowerShell profile and adds mise's shim directory
to the Windows user `PATH`. New shells can therefore run managed commands such
as `nvim`, `pi`, and `claude` directly. `dotctl` also installs a `gitbash.cmd`
launcher on the Windows user `PATH`, so entering `gitbash` in PowerShell or
Command Prompt opens an interactive Git Bash login shell with the expected
`MINGW64` environment.

When native Windows setup detects an installed WSL distribution, or when
`dotctl` runs inside NixOS-WSL or Ubuntu-WSL, it installs opt-in PowerShell and Git Bash
prompt integration for Herdr. From Fish inside WSL, both `powershell.exe` and
its shorter alias `winps` start a marked interop session and pass the calling
distribution name. The Windows prompts report drive paths such as `C:\\src` to
the WSL Herdr server as `/mnt/c/src`. Running `gitbash` from that PowerShell
keeps reporting directory changes because the marker is inherited by the child
shell. Native PowerShell and Git Bash sessions remain unchanged. Common drive
paths are converted without starting `wsl.exe`; unusual paths use `wslpath`
only after the working directory changes. Fish-specific WSL workarounds and
interoperability helpers are kept together in
`~/.config/fish/conf.d/wsl.fish`; Fish loads that file automatically and its
early guard leaves non-WSL systems unchanged.

## Docker

The system layer (`init`, `apply --only system`, full `apply`, and `update`)
installs Docker on Linux:

- Ubuntu, Ubuntu-WSL, and Debian use Docker's official signed APT repository
  (`linux/ubuntu` or `linux/debian`) for
  `docker-ce`, `docker-ce-cli`, `containerd.io`, `docker-compose-plugin`, and
  `docker-buildx-plugin`. Only missing packages are installed. Unsupported
  Ubuntu releases fail before adding a repository. Existing Docker APT sources
  are reused. Conflicting distro packages (such as `docker.io`, `containerd`,
  or `podman-docker`) are reported, never automatically removed or replaced;
  migrate them manually first. An unmanaged Docker CLI is also left untouched.
- An existing Docker Desktop WSL integration is preserved without installing
  or starting a second engine. Docker Desktop is not required for native WSL
  Docker, and is not installed by the native Windows setup.
- Omarchy installs `docker`, `docker-compose`, and `docker-buildx` from its
  system packages. NixOS and NixOS-WSL enable Docker declaratively.

On Ubuntu and Omarchy the local Docker service is enabled and started when
systemd is running. Without systemd, installation succeeds with instructions
for starting the daemon; on WSL, enable `[boot] systemd=true` in `/etc/wsl.conf`
and restart the distribution. No Docker daemon configuration is overwritten.

Adding the current user to `docker` grants **root-equivalent access** and
requires confirmation on Ubuntu and Omarchy. `--yes` accepts it; noninteractive
runs without `--yes` keep membership unchanged (use `sudo docker`). Log out and
back in after joining the group. NixOS-WSL retains its existing declarative
`hrudek` group membership; bare-metal NixOS does not grant it automatically.
`--dry-run` prints planned actions without changing packages, services, or groups.

`dotctl doctor` checks the CLI, Compose, Buildx, and daemon access as the current
user. It reports permission problems and stopped/unreachable daemons without
changing anything. To check a privileged local installation without joining the
group, run `sudo docker info` yourself.

## Deadbolt (SSH keys and signing secrets)

SSH keys, the SSH host list, and app-signing material live in
[Deadbolt](https://deadbolt.pw), in the vault this device joins. Nothing secret
is in this (public) repository. Full runs (`init`, `apply`, `update`) end with
the `secrets` layer (`dotctl apply --only secrets`), which sets up every machine
the same way.

- *SSH keys*: items of type `ssh` tagged **Dev Keys** (also `dotctl`, `ssh`),
  each with a field `file-name` (e.g. `github_id_ed25519`).
- *Files*: items of type `document` tagged **dotctl** (also `Dev Keys`), each
  with a field `dotctl-path`, the path below `$HOME` it is written to (e.g.
  `.ssh/config.d/hosts.conf`). The field is the only list; the repository keeps
  none.

**Installation (system layer).** Omarchy, Ubuntu and Debian/Raspberry Pi OS get
the standalone `deadbolt` CLI in `~/.local/bin` from the official install script
when it is missing; `dotctl update` runs `deadbolt update`. Only the `dev`
release channel has releases so far, so dotctl installs with
`DEADBOLT_CHANNEL=dev` (set `DEADBOLT_CHANNEL=stable` to override). Assumptions:
NixOS, both WSL flavours and native Windows are not set up by dotctl (the
prebuilt binary is not packaged for NixOS, and WSL used the Windows password
manager before); install Deadbolt there yourself if you need it, the secrets
layer skips them.

**Dotfiles.** `stow/ssh` links `~/.ssh/config.d/deadbolt.conf` (ssh uses the
systemd user agent at `$XDG_RUNTIME_DIR/ssh-agent.socket` while it holds keys,
otherwise `SSH_AUTH_SOCK`, e.g. an agent forwarded with `ssh -A`),
`~/.local/bin/deadbolt-ssh-load` and `~/.local/bin/git-ssh-sign`. dotctl
prepends `Include config.d/*.conf` to the otherwise unmanaged `~/.ssh/config`
(backup: `config.dotctl-backup.<time>`).

**Secrets layer.** When `deadbolt` is missing, locked, or this device has not
joined a vault, the layer is skipped with a one-line hint (`deadbolt unlock`,
`deadbolt join`) and the rest of the run goes on. Otherwise dotctl:

1. exports the public key of every Dev Keys SSH item to
   `~/.ssh/deadbolt/<file-name>.pub`, which `hosts.conf` names in
   `IdentityFile`;
2. writes every `dotctl` document to `$HOME/<dotctl-path>` (mode 600),
   including `~/.ssh/config.d/hosts.conf` and the iOS/Android signing files.
   Unchanged files are left alone; a file changed locally since the last sync
   (by Deadbolt or, before, by 1Password) is kept with a warning, never
   overwritten;
3. enables the systemd user ssh-agent (OpenSSH's `ssh-agent.socket`, or the
   dotctl unit `dotctl-ssh-agent.service` serving the same socket where the
   system ships none) and the user service `deadbolt-ssh-agent.service`. After
   login it waits up to 15 minutes for Deadbolt to be unlocked and loads every
   Dev Keys key into the agent (`deadbolt get -f private-key <id> | ssh-add -`;
   private keys never touch the disk, keys already loaded are skipped). dotctl
   loads them right away too. After a later `deadbolt unlock`, run
   `deadbolt-ssh-load`. When the system ships `ssh-agent.socket`, dotctl
   disables its own unit. If an ssh-agent not run by systemd already serves
   the socket path, dotctl leaves it running, loads the keys into it, and
   lists stopping it under *Still to do by hand*;
4. enables SSH signing of commits and tags with the key whose `file-name` is
   `git_signing_ed25519` (`~/.config/git/signing`, included by the Git config;
   disabled for work repositories), signing through the agent, and registers
   the key on GitHub once `gh` may manage signing keys:
   `gh auth refresh -h github.com -s admin:ssh_signing_key`.

   The ADB host key (`~/.android/adbkey`) is synced the same way, so a Fire TV
   that once allowed it ("Always allow from this computer") accepts every
   machine.

**New device.**

```sh
curl -fsSL https://deadbolt.pw/install | DEADBOLT_CHANNEL=dev sh   # or let dotctl apply --only system do it
deadbolt devices add      # on a device that has the vault: shows a code
deadbolt join <code>      # here
deadbolt unlock
dotctl apply
```

**Everyday use.**

- New SSH key: generate it (`ssh-keygen -t ed25519 -f nas_ed25519 -N ''`), add
  it, then delete the local private key:
  `deadbolt new ssh private-key=- file-name=nas_ed25519 --name "SSH: NAS" -t "Dev Keys" -t dotctl -t ssh < nas_ed25519`.
  Reference `~/.ssh/deadbolt/nas_ed25519.pub` with `IdentitiesOnly yes` in the
  hosts document, then run `dotctl apply --only secrets`.
- Change hosts: edit `~/.ssh/config.d/hosts.conf`, then upload it:
  `deadbolt set "SSH - hosts.conf" file=$HOME/.ssh/config.d/hosts.conf`.
  Other machines pick it up with their next dotctl run.
- New file: `deadbolt new document file=<file> dotctl-path=<path below $HOME> --name "<title>" -t dotctl -t "Dev Keys"`.

Whatever still needs your hands (unlocking Deadbolt, joining a vault, a `gh`
scope, a locally changed file, ...) is listed at the end of every `init`,
`apply`, `update`, `doctor`, and `stow` run under *Still to do by hand*, with
the exact commands; the list is empty once everything is set up.

`dotctl doctor` checks Deadbolt, the agent and its keys, the loader service, the
exported public keys, the files from Deadbolt, and Git signing.

### Removing 1Password from an existing machine

dotctl no longer installs or configures 1Password, and never reinstalls it. On
its next run it removes its own leftovers: the links into the deleted
`stow/1password` (`~/.local/bin/op`, `~/.config/1Password/ssh/agent.toml`) and
`~/.ssh/config.d/1password.conf`, the public keys exported to
`~/.ssh/1password` (once `hosts.conf` no longer names them), and, once the
Deadbolt keys are in the agent, the user service `dotctl-op-ssh-agent`. The rest is manual, once
Deadbolt works (`dotctl doctor`):

```sh
# Omarchy / Arch
sudo pacman -Rns 1password 1password-cli
# Ubuntu / Debian
sudo apt purge 1password-cli
sudo rm -f /etc/apt/sources.list.d/dotctl-1password.sources /etc/apt/keyrings/1password.asc
# headless machines, if dotctl has not removed it yet
systemctl --user disable --now dotctl-op-ssh-agent
rm -f ~/.config/systemd/user/dotctl-op-ssh-agent.service
# everywhere: CLI config and service account token, app socket, autostart
rm -rf ~/.config/op ~/.1password ~/.local/state/dotctl/1password ~/.ssh/1password
rm -f ~/.config/autostart/1password.desktop
```

NixOS: the `programs._1password*` options are gone from `nix/`; the next
`nixos-rebuild switch` removes the packages. Windows: `scoop uninstall
1password-cli`. Revoke the old dotctl service accounts in 1Password once no
machine uses them.

## Git identities

Both Git identities are linked on every Linux machine from
`stow/gitconfig/.config/git/` (native Windows keeps its own Git for Windows
configuration and is not managed):

- `config` holds the shared settings and the personal identity, which is the
  default everywhere
- `work_config` holds the work identity and is included via
  `includeIf "gitdir:~/code/work/"`, so it applies automatically to every
  repository (and worktree) below `~/code/work/`

Keep work repositories below `~/code/work/` and everything else elsewhere (e.g.
`~/code/`). GitHub and the company GitHub Enterprise authenticate through `gh`,
so no credential manager or password store is needed. `dotctl` logs `gh` in to
github.com; for work repositories, also run
`gh auth login --hostname siempelkamp.ghe.com` once (`dotctl doctor` warns
while that login is missing).
Machine-local Git settings belong in `~/.gitconfig.local`, which is included
last. Do not keep a regular `~/.gitconfig`: Git reads it after
`~/.config/git/config`, so it would override the identities (`dotctl doctor`
warns about it). Links from the former `~/.gitconfig`/`~/.gitconfig.profile`
layout are removed automatically.

Claude Code only reads skills from `~/.claude/skills`, a directory it also
writes to itself. `dotctl stow` therefore links each shared skill there
individually (`~/.claude/skills/<name>` → `~/.agents/skills/<name>`) and removes
links to skills that were deleted; native Windows gets copies instead.

The rest of the Claude Code setup mirrors Pi. `stow/claude` links
`CLAUDE.md` (imports the shared `~/.pi/agent/AGENTS.md`), `keybindings.json`,
the Catppuccin Macchiato theme in `themes/` and `statusline.sh`, which shows
Claude subscription usage. Claude Code rewrites `settings.json` itself, so
`dotctl apply --only integrations` merges the managed keys from
`packages/claude-settings.json` into it with `jq` (theme, status line,
experimental Code Mode), and sets the temp directory described under
[Disk cleanup](#disk-cleanup). It also adds the `executor` MCP server at user
scope.

`stow/opencode` links OpenCode's `~/.config/opencode/opencode.json` (system
theme, no self-update since mise updates OpenCode) file by file, because the
Herdr integration installs its plugins into the same directory. An unmanaged
`opencode.json` identical to the repository's is replaced by the link. OpenCode
V2 keeps its TUI settings in `cli.json`, where Herdr also registers its plugin,
so `dotctl apply --only integrations` merges the managed keys from
`packages/opencode-cli.json` into it with `jq`. `service.json` (remote access
password) stays local.

`claude-mods/session-tree` is a Claude Code mod that ports Pi's `/tree`.
`dotctl stow` links each mod in `claude-mods/` as a whole directory into
`~/.claude/mods/` (Claude Code refuses module files that are links pointing
outside the plugin folder, so Stow's file-by-file links do not work), and
`CLAUDE_CODE_PLUGIN_DIRS` in `packages/claude-settings.json` loads it in every
session. `/tree` opens the session tree in a pane:
`↑`/`↓` move, typing searches, `Enter` switches to the selected point (a user
message goes back into the prompt, as in Pi), `Shift+L` sets a label,
`Shift+T` shows label times, and `Esc` clears the search or closes the pane.
Before switching it asks whether to summarize the branch you leave, using Pi's
prompt. Tool calls are never shown. Claude Code does not pass Ctrl chords or
`←`/`→` to a pane, so Pi's filter, fold, page and copy keys are missing.

The switch appends an explicit `last-prompt` checkpoint to the session file
and reloads the session in place with `/resume <id>`. Claude Code already
keeps every branch in that file, so branches created with `/rewind` show up
too. Labels are kept in the mod's store, not in the session file. The
checkpoint format is internal to Claude Code, so a Claude Code update can
break the switch.

The tools layer installs the T3 Code CLI (`t3`) with the official installer
from `t3.codes` when `~/.local/bin/t3` is missing; `update` runs `t3 update`,
which asks before restarting a running service. On Omarchy the desktop app
provides `t3` itself and is left alone. On Debian and Ubuntu (including WSL)
with systemd, `t3 service install` also sets it up as a user service, and
lingering is enabled so it starts at boot without a login. A systemd drop-in
(`t3code.service.d/dotctl-path.conf`) puts the mise shims on the service PATH,
so T3 Code finds the mise-managed agents. Under WSL it also appends the
Windows directories that exist (`Windows/System32`,
`Windows/System32/WindowsPowerShell/v1.0`, `Windows` on the C: drive) after
the Linux ones, so agents find `powershell.exe`. The integrations layer adds
this repository and every Git repository directly below `~/code` as a T3 Code
project, since the server does not discover them itself; projects T3 Code
already knows, including ones removed in the app, are never re-added. Remote
access is chosen once by hand with `t3 up`, because it signs in interactively.

`dotctl apply --only integrations` publishes the T3 Code themes in
`packages/t3-themes/` (Catppuccin Macchiato) into `~/.t3/userdata/themes/`.
It also merges `packages/t3-settings.json` into `~/.t3/userdata/settings.json`
(each model runs in its own harness: Claude models in Claude, GPT models in
Codex, DeepSeek in OpenCode, Gemini in Antigravity, Grok in Grok Build; Pi stays off) and restarts the background service when that changes. The themes are copied,
not stowed, because T3 Code ignores symlinked theme files. Select it under Settings → Appearance, or switch all
clients of this machine's server with `t3 theme set catppuccin-macchiato`.

Azure DevOps over HTTPS is not configured. In the rare case it is still needed
from WSL, use Windows Git, which ships Git Credential Manager and signs in with
the company SSO in the browser:

```bash
git.exe clone https://dev.azure.com/<org>/<project>/_git/<repo>
```

### Migrating from dotctl < 0.4

Earlier versions selected a `personal` or `work` profile. `dotctl init
--profile ...` still works but ignores the option, and
`~/.config/dotctl/config` is no longer read (`dotctl doctor` points it out; it
can be deleted). On former work machines, dotctl no longer manages Git
Credential Manager, the GPG key, or `pass`; nothing is removed automatically.
If they are not used otherwise, clean up manually: `pass rm -r git` removes the
stored Git credentials, and on Ubuntu `sudo apt-get remove gcm` removes the Git
Credential Manager package.

Stow simulates changes before applying them and never uses `--adopt`.

Applications that write next to their configuration (Fish, Git, Herdr, Pi)
are listed in `packages/stow-no-folding.txt` and linked file by file
(`stow --no-folding`) into real directories. Their logs, sockets, sessions,
credentials, and plugin checkouts therefore stay in `$HOME` and never end up
in the repository; only the files tracked here are links. Other packages may
still be folded into a single directory link. If such a directory was folded
by an earlier dotctl version, `dotctl stow` moves it out of the repository
(including the runtime state written through the link) and relinks the
tracked files; `dotctl doctor` reports folded directories.

## Commands

```text
dotctl init
dotctl apply [--only system|dotfiles|tools|integrations|secrets]
dotctl update
dotctl doctor
dotctl stow
dotctl link
dotctl help
dotctl version
```

Global flags may appear before or after the command:

- `--dry-run` prints mutating commands without running them
- `--yes`, `-y` accepts prompts
- `--verbose`, `-v` prints commands
- `--no-color` disables color

`apply` converges either the complete setup or a selected layer without pulling
the repository. GitHub authentication may open an interactive login; for
non-interactive use, authenticate beforehand or provide `GH_TOKEN`.

`update` fast-forwards the repository when clean, reapplies the setup, refreshes
managed tools and integrations, and runs `doctor`. If the repository has
uncommitted changes, it warns and skips the pull, but updates software using
the current checkout. A clean repository with a detached HEAD or no upstream
still cannot be pulled.

`doctor` performs read-only checks of the current installation.

## Managed tools and integrations

Portable Linux development tools, including `direnv`, are declared in
`stow/mise/.config/mise/config.toml`. Fish and Zsh load the direnv shell hook; on Linux, `dotctl` also adds a marked mise activation block to `~/.bashrc` so Bash finds the mise tools;
because that block only runs in interactive shells, on Ubuntu, Debian and
Omarchy `dotctl` also links the tools listed in `packages/mise-global-links.txt`
(OpenCode, Claude Code, Codex, Copilot, Antigravity, Grok and Pi) from `/usr/local/bin` to their
mise shims, using sudo when the directory is not writable, so `sh -c`, services
and apps find them too. It never replaces a file or symlink it did not create,
skips tools without a shim, and removes its own links for tools dropped from the
list. `DOTCTL_GLOBAL_BIN_DIR` overrides the link directory. With the same rules
it links `~/.opencode/bin/opencode` to the OpenCode shim, because the OpenCode
desktop app on Windows only accepts a WSL distribution with that executable.
Project `.envrc` files still require an explicit `direnv allow`. NixOS retains
its system-level direnv/nix-direnv integration as well. The minimal native Windows toolset is in
`windows/mise.toml`. On Linux, `dotctl` installs mise from `mise.run` into
`~/.local/bin` and uses `mise self-update`. On Windows, Scoop installs and
updates mise and native Windows prerequisites such as GCC, while `dotctl`
copies the Windows mise declaration to the global config shared by Git Bash and
PowerShell. Platform prerequisites live under `nix/`, `windows/`, and `packages/`.
On Linux, mise also updates the global tools within their version requests
(and itself first) once a day: the tools layer installs the
`mise-tool-update` systemd user service with `mise bootstrap services apply`,
and `dotctl doctor` checks it. Without a systemd user manager (WSL without
systemd) dotctl warns and skips the service.
Omarchy uses `packages/stow-omarchy.txt` and Ubuntu-WSL
`packages/stow-ubuntu-wsl.txt` instead of the desktop-oriented common Stow
selection; common packages a platform does not select are unstowed.

Integration and plugin sources are also declared in `packages/`. `dotctl`
installs and updates them idempotently as part of the normal apply flow.
This includes Pi packages from `packages/pi-packages.txt` (for example the
`pi-web-access` web search), which `dotctl` installs with `pi install` into
`~/.pi/agent/settings.json`; `dotctl doctor` reports missing ones. Where
Omarchy's own Pi extension already registers `web_search`, `dotctl` removes
`pi-web-access` instead, because Pi refuses to start on duplicate tool names. Optional
web search API keys belong in the untracked `~/.pi/agent/web-search.json`.

Pi extensions with a `package.json` under `stow/pi/.pi/agent/extensions/`
carry a committed `package-lock.json`. On Linux, the integrations layer runs
the mise task `pi:extensions`, which uses mise's Node.js to run `npm ci` in
each of these extensions. Their `node_modules` directories are gitignored.
`dotctl doctor` reports extensions whose dependencies are missing. To typecheck
and test all extensions, run:

```bash
mise run --cd ~/dotfiles pi:extensions:check
```

## Disk cleanup

On Ubuntu, Ubuntu-WSL, Debian and Omarchy (with a systemd user manager),
`dotctl` installs the `dotctl-disk-cleanup.timer` user timer. Once a day, after
missed runs too, it runs `dotctl disk-cleanup` at low CPU and I/O priority. It
deletes only what tools download or rebuild on demand:

- Docker images no container uses that were created more than 24 hours ago (so a
  daily rebuilt image keeps its previous version for a day as a rollback), and
  build cache older than 3 days. Volumes are never touched. To keep an image,
  give it the label `keep` (`LABEL keep=true` or `docker build --label keep=true`).
- the caches of mise, uv, pnpm and npm, through each tool's own prune command
- stale `git worktree` records (folders already gone for a week) of the
  repositories in `~/code`, `~/dotfiles`, `~/iac` and `~/rakazo`
- your own files in `/tmp` neither written nor read for 7 days, and empty folders
- the Terraform provider cache (`.cache/terraform/plugins`) of each worktree in
  `~/.t3/worktrees` unused for 3 days; `terraform init` downloads it again
- each Xcode DerivedData directory in `~/.cache/orbit-derived` (Orbit's local
  simulator builds) unused for 3 days, always as a whole

The last two skip anything a running process of yours still uses.

It only reports, and never deletes, mise tool versions no config uses (`mise
prune --dry-run`), T3 worktrees and scratch folders unchanged for 30 days, and
the largest projects in `~/code` unchanged for 30 days. Remove those by hand.

`systemd-tmpfiles` (`systemd-tmpfiles-clean.timer`, daily) also deletes files in
`~/.cache` unused for 30 days, except the caches listed in
`~/.config/user-tmpfiles.d/dotctl-cache.conf`, which their tools manage
themselves. Lingering is enabled so both timers run without a login.

On these machines Claude Code keeps its temp files (session scratchpads) in
`~/.cache/claude-tmp` instead of `/tmp`, which is RAM with a per-user quota.
`dotctl apply --only integrations` creates the directory and sets
`CLAUDE_CODE_TMPDIR` in `~/.claude/settings.json`; new sessions use it.
`systemd-tmpfiles` deletes its contents after 7 days without being read,
written or changed (the rule comes with `dotctl apply --only tools`). Freshly
extracted or cloned files with old modification dates count as new.

```bash
dotctl --dry-run disk-cleanup                        # show what it would delete
systemctl --user start dotctl-disk-cleanup.service   # run it now
journalctl --user -u dotctl-disk-cleanup -n 200      # what the last run did
systemctl --user list-timers dotctl-disk-cleanup.timer
```
