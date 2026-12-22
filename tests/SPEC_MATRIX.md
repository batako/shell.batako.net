# Test specification matrix

Every current user-operable behavior must have a checked test entry. CI fails if an unchecked entry is committed.

## Build and rendering

- [x] Production build completes
- [x] Package metadata identifies the private application as `shell.batako.net`
- [x] Release tags match the package version as `v<version>` in CI
- [x] Server rendering returns Batako Studio HTML
- [x] Page metadata uses the `cat README.md # Batako` shell title and explicitly serves the terminal favicon
- [x] Metadata resolves a self-referencing canonical URL to `https://shell.batako.net/`
- [x] Static sitemap exposes the production root URL without a manually maintained modification date
- [x] Robots policy permits crawling and points to the production sitemap
- [x] Static virtual filesystem remains sandboxed

## Boot and login

- [x] Initial load remains powered off until mouse, touch, or keyboard activation
- [x] The powered-off display shows the spaced `YUKI.N> READY?_` conversation fragment with a blinking terminal cursor
- [x] Power input unlocks audio before boot begins
- [x] The all-in-one CRT display expands to the full viewport before normal boot; one transform enlarges the fixed-layout screen so all four edges move in sync in portrait and landscape
- [x] A short, dense outward sweep of speed lines of varied lengths is visible only during the zoom, stays clear of the center, and does not intercept clicks
- [x] Reduced-motion mode shortens the power-on transition and hides speed lines
- [x] Reduced-motion boot reaches the interactive shell
- [x] Normal boot follows every configured line delay in order
- [x] Normal boot transitions through refresh, login, authentication, and shell
- [x] BIOS, login, and logout display the application release from package metadata without changing the simulated Debian or Linux version
- [x] systemd status labels use a dedicated colored span
- [x] Initial `cat README.md` command is typed and rendered
- [x] Initial `cat README.md` completion focuses the rendered terminal input
- [x] The mouse pointer stays hidden from power-on through the initial README and returns with user input
- [x] `?resume=x11` skips boot, login, and the initial README before restoring the shell

## Commands

- [x] Supported command list is explicit and locked
- [x] `help`, `pwd`, `date`, `echo`, `alias`, and `history`
- [x] Empty or whitespace-only input advances to a new prompt without entering history
- [x] `ls`, `ls -l`, `ls -a`, `ls -la`, and `ls -al`
- [x] `ls` handles files, directories, hidden files, invalid options, missing paths, and extra operands
- [x] `cd` handles directories, parent paths, home, missing paths, and non-directories
- [x] `cat` handles text files, URL files, directories, missing operands, and missing files
- [x] `tree` handles directories, files, and missing paths
- [x] `open` opens every configured URL and rejects invalid targets
- [x] `sound` mutes and resumes audio
- [x] `startx` performs a short screen transition and opens the configured GUI URL in the current tab
- [x] `clear`, Ctrl+L, and `exit`
- [x] Unsupported syntax and unknown commands return errors

## Content

- [x] Markdown uses Japanese only when it is the browser's highest-priority language
- [x] Markdown falls back to English for every other browser language
- [x] Language selection does not translate non-Markdown shell files
- [x] Profile shortcut and favorite words
- [x] The profile ends with a Staff section in English and Japanese, linking each of the five cats to its inline portrait
- [x] Skills shortcut and project references
- [x] Projects listing and shortcut use oldest-first development order; long listings show the initial Git date for each project link
- [x] Projects shortcut lists all seven projects in English and Japanese, and each URL opens its public destination
- [x] Contact shortcut and all profile URLs
- [x] URLs in command output are crawlable links that open in a separate tab
- [x] Blog remains a URL file and is not a shortcut

## Completion and keyboard

- [x] Command completion finds shared and unique matches
- [x] Path completion handles files, directories, and hidden files; it ignores letter case and inserts the stored spelling, including parent directories. Executed commands still require the exact path.
- [x] Multiple path matches appear on the first Tab even when they share a longer prefix
- [x] Candidate menu appears directly below the active input
- [x] Active candidate is highlighted and mirrored into the input
- [x] Tab, Shift+Tab, and arrow keys cycle candidates
- [x] Enter accepts and Escape restores the original input
- [x] Arrow keys navigate command history

## Mouse operation

- [x] Clicking the current prompt path types and runs `ls -l` without hidden entries
- [x] Repeated clicks during mouse command typing do not start duplicate commands
- [x] Listing actions support the current directory, parent directory, child directories, and prompt ancestors
- [x] Directory actions visibly run `cd` followed by `ls -l`; manually entered `ls -la` still shows hidden entries
- [x] File actions visibly run `cat`, and URL actions animate typing and render the `open` command and its output before opening a separate tab
- [x] Existing `~/...` references in file output use file and directory actions, while URL references animate typing and display the command before navigation without typing audio
- [x] Mouse-generated commands are retained in shell history

## Pictures

- [x] Pictures lists the five LINE sticker portraits; imgcat and clicking a PNG show the image inline, without leaving the terminal
- [x] The five image entries in ls -l Pictures show the cats’ known birthdays, with ?? for an unknown day
- [x] Missing or unsupported images return an error

## Audio

- [x] The CRT wake and startup beep play once as the zoom ends and the boot view opens, not on the click or when POST finishes. A late audio unlock does not replay the cue or delay the boot. Login typing, authentication, and initial command sounds keep their separate triggers
- [x] Every audible command error uses one shared beep path
- [x] Muted errors stay silent
- [x] Sound button mutes and resumes audio
- [x] Web Audio nodes are created and scheduled for every configured effect
- [x] Missing Web Audio support fails safely

## Presentation and accessibility

- [x] Animated CRT instability is limited to startup; the shell uses faint static scan lines, grain, and phosphor dots
- [x] CRT layers stay behind the text and preserve the pre-effect BIOS and OS colors
- [x] The power-on display expands to fill the viewport. Boot and console views show the full screen without a bezel or inset frame, while keeping scan lines and static grain
- [x] The interactive shell has no viewport-wide distortion filter or position jitter, so text, inline images, selections, and links stay in place. A static mask and a subtle text glow preserve the CRT finish
- [x] The BIOS cursor uses the same line grid as the log, and the boot and login cursor blocks use the full font size and extend below the baseline without changing line spacing
- [x] BIOS and system startup lines append to the same log, keeping their horizontal positions as the log scrolls; phosphor glow remains, but viewport curvature and text jitter do not move the boot text
- [x] Normal boots scroll overflowing log lines smoothly; reduced-motion boots do not animate scrolling
- [x] Reduced-motion mode disables the instability overlay while keeping the static CRT finish
- [x] Terminal input and sound button have accessible names
- [x] The small intro display has faint static scan lines and a faint text glow without a static-snow animation; the effect stays inside the screen and does not intercept clicks. The scan lines, glass reflection, and text glow are hidden during the zoom, without removing the speed lines or the boot view’s CRT finish
- [x] The power-off scene shows a straight-on view of a centered, textured beige computer with the original case proportions, a recessed CRT and floppy slot, and a fictional badge showing a single banana with a visible stem instead of the Apple mark; it remains clickable everywhere, with a pointer cursor on the display itself
- [x] Output clicks focus the prompt without scrolling while text selection preserves reading position
- [x] Printable keyboard input restores prompt focus without stealing copy shortcuts
- [x] Scrolling away from the bottom pauses automatic following until a command is executed
- [x] Completion list uses listbox and selected-option semantics
- [x] Completion list and active-candidate CSS contracts are present

Manual compatibility check (unverified): In Safari on iPhone, turn on the display, check that text and inline images remain legible and stable when scrolling, and tap an image shortcut to confirm it still responds.
