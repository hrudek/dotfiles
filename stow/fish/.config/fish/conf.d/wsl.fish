# WSL-only shell integration and Windows interoperability helpers.
# Fish loads conf.d snippets automatically before config.fish.
# WSL login shells (`login -- user`) lack WSL_DISTRO_NAME; check the runtime too.
if not set -q WSL_DISTRO_NAME; and not test -e /proc/sys/fs/binfmt_misc/WSLInterop; and not test -d /run/WSL
    return
end

if not set -q WSL_DISTRO_NAME; and command -q wslpath
    # \\wsl.localhost\<distro>\ or, on older WSL, \\wsl$\<distro>\
    set -l distro (wslpath -w / 2>/dev/null | string match -r '^\\\\\\\\wsl(?:\.localhost|\$)\\\\([^\\\\]+)')[2]
    if test -n "$distro"
        set -gx WSL_DISTRO_NAME $distro
    end
end

# `login` resets PATH, so WSL login shells lack the Windows directories and
# powershell.exe although interop works. Append them, never prepend.
if not command -q powershell.exe
    set -l drive /mnt/c
    if command -q wslpath; and set -l c (wslpath -u 'C:\\' 2>/dev/null); and test -n "$c"
        set drive (string trim --right --chars=/ -- $c)
    end
    for dir in $drive/Windows/System32 $drive/Windows/System32/WindowsPowerShell/v1.0 $drive/Windows
        test -d $dir; and fish_add_path --global --append --path $dir
    end
end

if status is-interactive
    # Windows Terminal enables the kitty keyboard protocol, which sends CSI u
    # sequences that break interactive CLI tools (az, ssh-keygen, etc.).
    # Pop the protocol stack before each external command so they see a plain terminal.
    function fish_preexec --on-event fish_preexec
        printf '\e[<u'
    end
end

function __herdr_wsl_powershell
    if not command -q powershell.exe
        echo 'powershell.exe is not available through WSL interop' >&2
        return 1
    end

    set -lx HERDR_WSL_INTEROP 1
    set -lx HERDR_WSL_DISTRO $WSL_DISTRO_NAME
    set -lx HERDR_WSL_MOUNT_ROOT /mnt

    set -l bridge_vars HERDR_WSL_INTEROP HERDR_WSL_DISTRO HERDR_WSL_MOUNT_ROOT
    set -l inherited_wsl_env
    if set -q WSLENV; and test -n "$WSLENV"
        set inherited_wsl_env $WSLENV
    end
    set -lx WSLENV (string join : $bridge_vars $inherited_wsl_env)

    # Mark the containing Herdr workspace while its Windows shell is active.
    # A pane-specific metadata source avoids colliding with another winps pane.
    set -l metadata_reported false
    set -l metadata_source
    set -l herdr_bin
    if set -q HERDR_WORKSPACE_ID HERDR_PANE_ID
        if set -q HERDR_BIN_PATH; and test -x "$HERDR_BIN_PATH"
            set herdr_bin $HERDR_BIN_PATH
        else if command -q herdr
            set herdr_bin (command -s herdr)
        end
        if test -n "$herdr_bin"
            set metadata_source "dotfiles:winps:$HERDR_PANE_ID"
            if command "$herdr_bin" workspace report-metadata "$HERDR_WORKSPACE_ID" \
                    --source "$metadata_source" --token 'windows=' >/dev/null 2>&1
                set metadata_reported true
            end
        end
    end

    command powershell.exe $argv
    set -l powershell_status $status

    if $metadata_reported
        command "$herdr_bin" workspace report-metadata "$HERDR_WORKSPACE_ID" \
            --source "$metadata_source" --clear-token windows >/dev/null 2>&1
    end

    return $powershell_status
end

# Make the regular interop command behave like winps. `command` inside the
# helper bypasses this function when it starts the Windows executable.
function powershell.exe --description 'Start Windows PowerShell with Herdr WSL cwd reporting'
    __herdr_wsl_powershell $argv
end

function winps --description 'Alias for Herdr-aware powershell.exe'
    __herdr_wsl_powershell $argv
end
