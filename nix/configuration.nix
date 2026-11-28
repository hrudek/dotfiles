# Edit this configuration file to define what should be installed on
# your system.  Help is available in the configuration.nix(5) man page
# and in the NixOS manual (accessible by running ‘nixos-help’).

{ config, pkgs, ... }:

let
  packages = import ./packages.nix { inherit pkgs; };
in

{

  imports = [
    # Include the results of the hardware scan.
    /etc/nixos/hardware-configuration.nix
    ./hosts/hp-elitebook-645-g9.nix
  ];

  # Bootloader.
  boot.loader.systemd-boot.enable = true;
  boot.loader.efi.canTouchEfiVariables = true;

  networking.hostName = "nixos"; # Define your hostname.
  # networking.wireless.enable = true;  # Enables wireless support via wpa_supplicant.

  # Configure network proxy if necessary
  # networking.proxy.default = "http://user:password@proxy:port/";
  # networking.proxy.noProxy = "127.0.0.1,localhost,internal.domain";

  # Enable networking
  networking.networkmanager.enable = true;
  networking.firewall.allowedTCPPorts = [ 53317 ];
  networking.firewall.allowedUDPPorts = [ 53317 ];

  # Set your time zone.
  time.timeZone = "Europe/Berlin";

  # Select internationalisation properties.
  i18n.defaultLocale = "en_US.UTF-8";

  i18n.extraLocaleSettings = {
    LC_ADDRESS = "de_DE.UTF-8";
    LC_IDENTIFICATION = "de_DE.UTF-8";
    LC_MEASUREMENT = "de_DE.UTF-8";
    LC_MONETARY = "de_DE.UTF-8";
    LC_NAME = "de_DE.UTF-8";
    LC_NUMERIC = "de_DE.UTF-8";
    LC_PAPER = "de_DE.UTF-8";
    LC_TELEPHONE = "de_DE.UTF-8";
    LC_TIME = "de_DE.UTF-8";
  };

  # X server hosts the i3 session.
  services.xserver.enable = true;

  # Use GDM for session selection and prefer i3 as the default session.
  services.displayManager.gdm.enable = true;
  # Keep a GUI desktop available in GDM as a fallback desktop session.
  services.desktopManager.gnome.enable = true;

  # Enable i3 and its standard screen locker.
  services.xserver.windowManager.i3 = {
    enable = true;
    extraPackages = with pkgs; [
      i3status
      i3lock
    ];
  };

  # Portal setup. On X11 only the GTK backend is needed; screen sharing works
  # through plain X capture rather than a compositor portal.
  xdg.portal = {
    enable = true;
    extraPortals = with pkgs; [
      xdg-desktop-portal-gtk
    ];
  };

  # The i3 module registers the "none+i3" session with the greeter itself.
  services.displayManager.defaultSession = "none+i3";

  # Enables Gnome Keyring to store secrets for applications.
  services.gnome.gnome-keyring.enable = true;

  # Required for rpi-imager: allows read/write access to storage devices
  services.udisks2.enable = true;

  # Required for privilege escalation prompts in graphical applications.
  security.polkit.enable = true;

  # Preserve X environment variables when escalating with sudo.
  security.sudo.extraConfig = ''
    Defaults env_keep = "DISPLAY XAUTHORITY"
  '';

  security.pam.services.login.enableGnomeKeyring = true;
  security.pam.services.gdm-password.enableGnomeKeyring = true;
  # Configure the common X11 keymap. Device-specific rewrites for the laptop
  # keyboard are defined in keyboard-remaps.nix.
  services.xserver.xkb = {
    layout = "us";
    variant = "";
    options = "";
  };

  # Touchpad and pointer behaviour, previously set in the sway config.
  services.libinput = {
    enable = true;
    touchpad = {
      naturalScrolling = true;
      tapping = true;
      tappingButtonMap = "lrm";
      disableWhileTyping = true;
    };
    mouse.naturalScrolling = true;
  };

  # Configure console keymap
  console.keyMap = "us";

  # Enable CUPS to print documents.
  services.printing.enable = true;
  services.printing.drivers = [ pkgs.hplipWithPlugin ];

  services.avahi = {
    enable = true;
    nssmdns4 = true;
    openFirewall = true;
  };

  # Native container engine; group access is not granted automatically here.
  virtualisation.docker.enable = true;
  virtualisation.docker.package = pkgs.docker_29;

  # KVM/QEMU virtualization for VMs (e.g. Windows guest via virt-manager).
  # OVMF gives UEFI + Secure Boot; swtpm emulates TPM 2.0, required by Win11.
  virtualisation.libvirtd = {
    enable = true;
    qemu = {
      package = pkgs.qemu_kvm;
      swtpm.enable = true;
    };
  };
  programs.virt-manager.enable = true;

  services.logind.settings.Login = {
    # Closing the lid suspends first, then hibernates after the delay below.
    # This keeps short lid-closed periods quick to resume.
    HandleLidSwitch = "suspend-then-hibernate";
    # logind counts the session as docked while a second display is connected,
    # and the external monitor is the only enabled output anyway, so closing the
    # lid there should keep the machine running rather than put it to sleep.
    HandleLidSwitchDocked = "ignore";
    IdleAction = "suspend-then-hibernate";
    # Suspend after 30 minutes of session inactivity. xidlehook blanks the
    # screen after 10 minutes; hibernation follows the delay configured below.
    IdleActionSec = "30min";
  };

  systemd.sleep.settings.Sleep = {
    # Stay suspended for five hours before hibernating on battery power.
    HibernateDelaySec = "5h";
    SuspendEstimationSec = "45min";
    HibernateOnACPower = "no";
  };

  # Enable sound with pipewire.
  services.pulseaudio.enable = false;
  security.rtkit.enable = true;
  services.pipewire = {
    enable = true;
    alsa.enable = true;
    alsa.support32Bit = true;
    pulse.enable = true;
    # If you want to use JACK applications, uncomment this
    #jack.enable = true;

    # use the example session manager (no others are packaged yet so this is enabled by default,
    # no need to redefine it in your config for now)
    #media-session.enable = true;
  };

  services.tailscale = {
    enable = true;
    # Enable tailscale at startup

    # If you would like to use a preauthorized key
    #authKeyFile = "/run/secrets/tailscale_key";
  };

  # Tune CPU behavior based on power source.
  services.auto-cpufreq = {
    enable = true;
    settings = {
      # Keep battery mode cool and conservative.
      battery = {
        governor = "powersave";
        turbo = "never";
      };
      # Use full CPU performance when plugged in.
      charger = {
        governor = "performance";
        turbo = "auto";
      };
    };
  };

  # Avoid competing CPU power-policy managers; auto-cpufreq handles this.
  services.power-profiles-daemon.enable = false;

  # Enable the kernel power-management hooks used by NixOS power options.
  powerManagement.enable = true;

  # PowerTOP autotune disabled: it sets USB autosuspend on all devices, which
  # causes input freezes on external HID peripherals (keyboard/mouse dongle).
  # auto-cpufreq handles CPU scaling; thermald handles thermal management.
  powerManagement.powertop.enable = false;

  # Let the firmware/OS react to thermal pressure and prevent overheating.
  services.thermald.enable = true;

  # Enable touchpad support (enabled default in most desktopManager).
  # services.xserver.libinput.enable = true;

  # Define a user account. Don't forget to set a password with ‘passwd’.
  users.users.hrudek = {
    isNormalUser = true;
    description = "Hendrik Rudek";
    extraGroups = [
      "networkmanager"
      "wheel"
      "libvirtd"
    ];
    # Use zsh as the default login shell
    shell = pkgs.fish;
  };

  # Install firefox.
  programs.firefox.enable = true;

  # Enable the local file sharing application.
  programs.localsend.enable = true;

  # Allow unfree packages
  nixpkgs.config.allowUnfree = true;

  # 1Password app (SSH agent, see stow/ssh) and the setgid op CLI it integrates with.
  programs._1password.enable = true;
  programs._1password-gui = {
    enable = true;
    polkitPolicyOwners = [ "hrudek" ];
  };

  # Enable modern nix CLI + flakes
  nix.settings.experimental-features = [
    "nix-command"
    "flakes"
  ];

  # Enable zsh and some common modules (completions, etc.)
  programs.zsh.enable = true;
  programs.zsh.ohMyZsh.enable = false; # optional, disable if you prefer manual config

  # Enable fish shell
  programs.fish.enable = true;
  programs.zoxide.enable = true;
  programs.direnv = {
    enable = true;
    nix-direnv.enable = true;
  };
  programs.dconf.enable = true;

  programs.nix-ld.enable = true;
  programs.nix-ld.libraries = with pkgs; [
    libsecret
    glib
  ];

  environment.systemPackages = packages.common ++ packages.desktop;

  fonts = {
    packages = packages.fonts.common ++ packages.fonts.desktopOnly;
    fontconfig = {
      enable = true;
      defaultFonts = {
        sansSerif = [ "Inter" ];
        serif = [ "Inter" ];
        monospace = [
          "JetBrainsMono Nerd Font"
          "Symbols Nerd Font"
        ];
        emoji = [ "OpenMoji Color" ];
      };
    };
  };

  # Explicitly keep USB HID devices (keyboard, mouse dongle) out of autosuspend.
  # Belt-and-suspenders: powertop is disabled, but guard against any future
  # power manager re-enabling it.
  services.udev.extraRules = ''
    ACTION=="add", SUBSYSTEM=="usb", DRIVERS=="usbhid", TEST=="power/control", ATTR{power/control}="on"

    # Allow browser-based configurators such as Keychron Launcher to access
    # the Keychron Q11 through WebHID.
    KERNEL=="hidraw*", ATTRS{idVendor}=="3434", ATTRS{idProduct}=="01e0", GROUP="users", MODE="0660"

    # The Logi Bolt receiver can fire spuriously out of s2idle. Runtime
    # autosuspend stays off (rule above); this only stops the receiver from
    # arming a wake. The lid and power button still wake the machine; the mouse
    # and keyboard connected through the receiver no longer do.
    ACTION=="add", SUBSYSTEM=="usb", ATTR{idVendor}=="046d", ATTR{idProduct}=="c548", ATTR{power/wakeup}="disabled"

  '';

  # Some programs need SUID wrappers, can be configured further or are
  # started in user sessions.
  # programs.mtr.enable = true;
  # programs.gnupg.agent = {
  #   enable = true;
  #   enableSSHSupport = true;
  # };

  # List services that you want to enable:

  # Enable the OpenSSH daemon.
  # services.openssh.enable = true;

  # Open ports in the firewall.
  # networking.firewall.allowedTCPPorts = [ ... ];
  # networking.firewall.allowedUDPPorts = [ ... ];
  # Or disable the firewall altogether.
  # networking.firewall.enable = false;

  # This value determines the NixOS release from which the default
  # settings for stateful data, like file locations and database versions
  # on your system were taken. It‘s perfectly fine and recommended to leave
  # this value at the release version of the first install of this system.
  # Before changing this value read the documentation for this option
  # (e.g. man configuration.nix or on https://nixos.org/nixos/options.html).
  system.stateVersion = "25.11"; # Did you read the comment?

}
