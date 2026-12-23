# User-local executables include dotctl and, on Ubuntu, the mise bootstrap.
export PATH="$HOME/.local/bin:$PATH"

for dir in "$HOME/.nix-profile/bin" /nix/var/nix/profiles/default/bin; do
  if [[ -d "$dir" && ":$PATH:" != *":$dir:"* ]]; then
    export PATH="$PATH:$dir"
  fi
done
unset dir

# Let GPG/pinentry ask for passphrases in the current terminal.
export GPG_TTY="$(tty)"
gpg-connect-agent updatestartuptty /bye >/dev/null 2>&1 || true

# Load tools managed by mise. Keep the shell usable before the initial install.
if command -v mise >/dev/null 2>&1; then
  eval "$(mise activate zsh)"
fi

# Enable zoxide's `z` directory-jump command unless the system configuration
# (for example NixOS programs.zoxide) has already initialized it.
if command -v zoxide >/dev/null 2>&1 && (( ! $+functions[__zoxide_z] )); then
  eval "$(zoxide init zsh)"
fi

# Load per-directory env vars, unless NixOS already initialized the hook.
if command -v direnv >/dev/null 2>&1 && (( ! $+functions[_direnv_hook] )); then
  eval "$(direnv hook zsh)"
fi

# Set up the prompt

autoload -Uz promptinit
promptinit
prompt adam1


# Use emacs keybindings even if our EDITOR is set to vi
bindkey -e

# Keep 1000 lines of history within the shell and save it to ~/.zsh_history:
HISTSIZE=1000
SAVEHIST=1000
HISTFILE=~/.zsh_history

# Additional settings for history
setopt histignorealldups sharehistory
setopt APPEND_HISTORY            # Don’t overwrite, just append
setopt HIST_IGNORE_DUPS          # Don’t record duplicate commands
setopt SHARE_HISTORY             # Share history across all sessions
setopt INC_APPEND_HISTORY_TIME   # Save each command immediately with timestamp

# Use modern completion system
autoload -Uz compinit
compinit

zstyle ':completion:*' auto-description 'specify: %d'
zstyle ':completion:*' completer _expand _complete _correct _approximate
zstyle ':completion:*' format 'Completing %d'
zstyle ':completion:*' group-name ''
zstyle ':completion:*' menu select=2
eval "$(dircolors -b)"
zstyle ':completion:*:default' list-colors ${(s.:.)LS_COLORS}
zstyle ':completion:*' list-colors ''
zstyle ':completion:*' list-prompt %SAt %p: Hit TAB for more, or the character to insert%s
zstyle ':completion:*' matcher-list '' 'm:{a-z}={A-Z}' 'm:{a-zA-Z}={A-Za-z}' 'r:|[._-]=* r:|=* l:|=*'
zstyle ':completion:*' menu select=long
zstyle ':completion:*' select-prompt %SScrolling active: current selection at %p%s
zstyle ':completion:*' use-compctl false
zstyle ':completion:*' verbose true

zstyle ':completion:*:*:kill:*:processes' list-colors '=(#b) #([0-9]#)*=0=01;31'
zstyle ':completion:*:kill:*' command 'ps -u $USER -o pid,%cpu,tty,cputime,cmd'

export PATH=$PATH:/snap/bin
export TERM=xterm
