"use client";

import {
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import Image from "next/image";
import { version } from "../package.json";
import { RetroAudio } from "./retro-audio";
import { navigateCurrentTab } from "./browser-navigation";
import {
  commonPrefix,
  type CompletionCandidate,
  type ContentLanguage,
  detectContentLanguage,
  isXSessionResume,
  nextCompletionIndex,
  parseLsArguments,
  shouldPlayErrorTone,
} from "./shell-logic";

type FileNode = {
  type: "file" | "directory" | "url" | "image";
  content?: string;
  localizedContent?: Record<ContentLanguage, string>;
  url?: string;
  listingDate?: string;
  image?: {
    src: string;
    label: Record<ContentLanguage, string>;
    size: number;
    width: number;
    height: number;
  };
  children?: Record<string, FileNode>;
};

type ListingEntry = {
  name: string;
  path: string;
  prefix?: string;
  type: FileNode["type"];
  url?: string;
};

type ListingData = {
  entries: ListingEntry[];
  long: boolean;
  total?: number;
};

type Output = {
  id: number;
  kind: "command" | "text" | "error" | "system" | "tree" | "listing";
  content: ReactNode;
  listing?: ListingData;
  prompt?: string;
};

type BootLine = {
  text: string;
  delay: number;
  tone?:
    | "brand"
    | "bios-dim"
    | "bios-status"
    | "loader"
    | "dim"
    | "ok"
    | "kernel"
    | "login";
};

type BootPhase =
  | "power-off"
  | "powering-on"
  | "boot"
  | "refresh-login"
  | "login"
  | "refresh-shell"
  | "shell";

function BootText({ text }: { text: string }) {
  const status = text.match(/^(\[\s*(OK|FAILED|DEPEND|WARN)\s*\])(.*)$/);

  if (!status) return <>{text || "\u00a0"}</>;

  return (
    <>
      <span className={`boot-status boot-status-${status[2].toLowerCase()}`}>
        {status[1]}
      </span>
      {status[3]}
    </>
  );
}

function entryActionLabel(entry: ListingEntry) {
  if (entry.type === "directory") {
    if (entry.name === ".") return "List current directory";
    if (entry.name === "..") return "Open parent directory";
    return `Open directory ${entry.name}`;
  }
  if (entry.type === "image") return "Show image " + entry.name;
  if (entry.type === "url") return `Open URL ${entry.name}`;
  return `Read file ${entry.name}`;
}

function LinkifiedText({
  text,
  onPathActivate,
}: {
  text: string;
  onPathActivate?: (entry: ListingEntry) => void;
}) {
  return text.split(/(https?:\/\/[^\s]+|~\/[A-Za-z0-9._/-]+)/g).map((part, index) => {
    if (/^https?:\/\//.test(part)) {
      return (
      <a
        className="output-link"
        draggable={false}
        href={part}
        key={`${part}-${index}`}
        rel="noopener noreferrer"
        target="_blank"
      >
        {part}
      </a>
      );
    }

    if (part.startsWith("~/") && onPathActivate) {
      const path = normalizePath(part, HOME);
      const node = nodeAt(path);
      if (node) {
        const entry = { name: part, path, type: node.type, url: node.url };
        return (
          <button
            type="button"
            className="terminal-action"
            data-terminal-action
            key={`${part}-${index}`}
            onClick={() => onPathActivate(entry)}
            aria-label={entryActionLabel(entry)}
          >
            {part}
          </button>
        );
      }
    }

    return part;
  });
}

function ListingOutput({
  listing,
  onActivate,
}: {
  listing: ListingData;
  onActivate: (entry: ListingEntry) => void;
}) {
  return (
    <pre>
      {listing.total !== undefined && `total ${listing.total}\n`}
      {listing.entries.map((entry, index) => (
        <span key={`${entry.path}-${entry.name}`}>
          {entry.prefix}
          <button
            type="button"
            className="terminal-action"
            data-terminal-action
            onClick={() => onActivate(entry)}
            aria-label={entryActionLabel(entry)}
          >
            {entry.name}
          </button>
          {index < listing.entries.length - 1
            ? listing.long
              ? "\n"
              : "  "
            : ""}
        </span>
      ))}
    </pre>
  );
}

const HOME = "/home/batako";
export const COMMANDS = [
  "pwd",
  "ls",
  "cd",
  "cat",
  "imgcat",
  "tree",
  "clear",
  "history",
  "date",
  "echo",
  "alias",
  "help",
  "sound",
  "startx",
  "open",
  "exit",
];

export const GUI_URL = "https://batako.net";

const shortcuts: Record<string, string> = {
  profile: "cat ~/Profile/README.md",
  projects: "cat ~/Projects/README.md",
  skills: "cat ~/Profile/skills.md",
  contact: "cat ~/Contact/README.md",
};

const file = (content: string): FileNode => ({ type: "file", content });
const localizedFile = (content: Record<ContentLanguage, string>): FileNode => ({
  type: "file",
  localizedContent: content,
});
const directory = (children: Record<string, FileNode>): FileNode => ({
  type: "directory",
  children,
});

const projects = [
  {
    name: "beary-health",
    startedOn: "2025-09-29",
    url: "https://apps.apple.com/jp/app/beary-health/id6754749602",
    title: {
      en: "Beary Health",
      ja: "Beary Health",
    },
    description: {
      en: "An app for logging health checkups and blood test results and charting changes over time.",
      ja: "健診や血液検査の結果を記録し、数値の推移をグラフで確認できるアプリ。",
    },
  },
  {
    name: "rn-skia-sprite-animator",
    startedOn: "2025-11-07",
    url: "https://github.com/batako/react-native-skia-sprite-animator",
    title: {
      en: "RN Skia Sprite Animator",
      ja: "RN Skia Sprite Animator",
    },
    description: {
      en: "A React Native and Skia library for playing, editing, and saving sprite animations.",
      ja: "React NativeとSkiaでスプライトアニメーションの再生・編集・保存を組み込むライブラリ。",
    },
  },
  {
    name: "kali-linux",
    startedOn: "2026-06-03",
    url: "https://github.com/batako/kali-linux",
    title: {
      en: "kali-linux",
      ja: "kali-linux",
    },
    description: {
      en: "Kali Linux environment with kali-tools installed",
      ja: "kali-toolsを導入したKali Linux環境",
    },
  },
  {
    name: "kali-tools",
    startedOn: "2026-07-04",
    url: "https://github.com/batako/kali-tools",
    title: {
      en: "kali-tools",
      ja: "kali-tools",
    },
    description: {
      en: "Reconnaissance workflow wrapper with command output for review",
      ja: "実コマンドを確認できる偵察作業用ラッパー",
    },
  },
  {
    name: "req-firefox-extension",
    startedOn: "2026-07-04",
    url: "https://github.com/batako/req-firefox-extension",
    title: {
      en: "req-firefox-extension",
      ja: "req-firefox-extension",
    },
    description: {
      en: "Firefox extension that exports files consumed by custom commands",
      ja: "独自コマンドで利用するファイルを出力するFirefox拡張機能",
    },
  },
  {
    name: "viwelta",
    startedOn: "2026-11-17",
    url: "https://apps.apple.com/jp/app/viwelta-%E3%83%93%E3%82%A8%E3%83%AB%E3%82%BF/id6835807767",
    title: {
      en: "Viwelta",
      ja: "Viwelta（ビエルタ）",
    },
    description: {
      en: "An iPhone and iPad Safari extension for easier reading with shortcuts and auto-scroll.",
      ja: "Safariでの読書を、ショートカットや自動スクロールで快適にするiPhone・iPad向け拡張機能。",
    },
  },
  {
    name: "tsuifuda",
    startedOn: "2026-12-09",
    url: "https://github.com/tsuifuda",
    title: {
      en: "Tsuifuda Passkey Vault",
      ja: "対札（Tsuifuda Passkey Vault）",
    },
    description: {
      en: "An SDK for encrypting selected database fields and letting authorized users decrypt them with passkeys.",
      ja: "データベースの指定項目を暗号化し、許可された利用者がパスキーで復号するためのSDK。",
    },
  },
].sort((a, b) => a.startedOn.localeCompare(b.startedOn));

function projectReadme(language: ContentLanguage) {
  return [
    language === "ja" ? "# プロジェクト" : "# Projects",
    "",
    ...projects.flatMap(({ name, title, description }) => [
      title[language] + "  ~/Projects/" + name + ".url",
      "  " + description[language],
      "",
    ]),
    language === "ja" ? "実行例：open ~/Projects/viwelta.url" : "Try: open ~/Projects/viwelta.url",
  ].join("\n");
}

function portrait(name: string, en: string, ja: string, size: number, width: number, height: number, birthday: string): FileNode {
  return {
    type: "image",
    listingDate: birthday,
    image: { src: "/images/" + name + ".png", label: { en, ja }, size, width, height },
  };
}

const vfs = directory({
  home: directory({
    batako: directory({
      ".zshrc": file(
        [
          "# batako workstation shell configuration",
          'ZSH_THEME="batako"',
          "",
          "alias profile='cat ~/Profile/README.md'",
          "alias projects='cat ~/Projects/README.md'",
          "alias skills='cat ~/Profile/skills.md'",
          "alias contact='cat ~/Contact/README.md'",
        ].join("\n"),
      ),
      "README.md": localizedFile({
        en: [
          "# workstation",
          "",
          "owner: batako",
          "",
          'Type "help" for available commands.',
        ].join("\n"),
        ja: [
          "# workstation",
          "",
          "owner: batako",
          "",
          '利用可能なコマンドは "help" で確認できます。',
        ].join("\n"),
      }),
      Profile: directory({
        "README.md": localizedFile({
          en: [
            "# Profile",
            "",
            "I have a background in web application development, primarily frontend,",
            "with full-stack experience using Ruby on Rails.",
            "",
            "I am currently focused on hands-on web security learning through TryHackMe",
            "and building tools that support my own workflow.",
            "",
            "## Favorite Words",
            "",
            '"Face reality! Virtual reality is the only reality we\'ve got."',
            "",
            "Adapted from a line in the manga Ressentiment.",
            "",
            "## Staff",
            "",
            "- Dayan: Water Supply Technician  ~/Pictures/dayan.png",
            "- Vanilla: Water Source Scout  ~/Pictures/vanilla.png",
            "- Maple: Comfort Researcher  ~/Pictures/maple.png",
            "- Al: Play Coordinator  ~/Pictures/aru.png",
            "- Suguri: Lookout  ~/Pictures/suguri.png",
          ].join("\n"),
          ja: [
            "# プロフィール",
            "",
            "主にフロントエンドを中心としたWebアプリケーション開発の経験があり、",
            "Ruby on Railsを使ったフルスタック開発にも携わってきました。",
            "",
            "現在はTryHackMeでWebセキュリティを実践的に学びながら、",
            "自分の作業を支援するツールを作っています。",
            "",
            "## 好きな言葉",
            "",
            '「現実を直視しろ。おれ達にはもう仮想現実しかないんだ。」',
            "",
            "漫画『ルサンチマン』の一節をもとにしています。",
            "",
            "## スタッフ",
            "",
            "- ダヤン：給水設備係  ~/Pictures/dayan.png",
            "- バニラ：水源調査員  ~/Pictures/vanilla.png",
            "- メイプル：快適環境調査員  ~/Pictures/maple.png",
            "- アル：遊び企画担当  ~/Pictures/aru.png",
            "- スグリ：見守り係  ~/Pictures/suguri.png",
          ].join("\n"),
        }),
        "skills.md": localizedFile({
          en: [
            "# Skills",
            "",
            "Frontend-focused web developer with about 10 years of experience.",
            "Able to build and deliver full-stack applications independently with Ruby on Rails.",
            "",
            "## Primary",
            "- Ruby on Rails: full-stack application development",
            "- TypeScript / JavaScript: day-to-day frontend development",
            "- React: current frontend focus; used professionally on several projects",
            "- Vue 2 / Vue 3: previous primary frontend framework",
            "  - Options API / Composition API",
            "  - Vuex / Pinia",
            "",
            "## Professional Experience",
            "- Docker / Docker Compose: development environments",
            "- AWS: EC2 setup; ECS operation and log inspection",
            "- Linux: daily command-line use and EC2 server setup",
            "- PostgreSQL: application development through Rails",
            "- Testing: RSpec / Jest",
            "- CI/CD: GitHub Actions",
            "",
            "## Additional Experience",
            "- AWS: S3 / Amplify / Route 53",
            "- Bash / Zsh: personal scripts and shell environment",
            "- PHP / Python: limited professional experience",
            "",
            "## Security Learning",
            "- Web penetration testing through TryHackMe",
            "- Hands-on practice from service enumeration through privilege escalation",
            "- Hands-on use: Nmap, Burp Suite, Gobuster, ffuf, Hydra, Metasploit,",
            "  John the Ripper, Wireshark, and SQLmap",
            "- Built a Kali Linux environment with kali-tools installed",
            "  See: ~/Projects/kali-linux.url",
            "- Built kali-tools, a reconnaissance wrapper that automates workflows",
            "  and prints the underlying commands for review",
            "  See: ~/Projects/kali-tools.url",
            "- Built req-firefox-extension to export files consumed by custom commands",
            "  See: ~/Projects/req-firefox-extension.url",
          ].join("\n"),
          ja: [
            "# スキル",
            "",
            "フロントエンドを中心に約10年のWeb開発経験があります。",
            "Ruby on Railsを使い、フルスタックのアプリケーションを一人で構築・提供できます。",
            "",
            "## 主な技術",
            "- Ruby on Rails：フルスタックのアプリケーション開発",
            "- TypeScript / JavaScript：日常的なフロントエンド開発",
            "- React：現在の主なフロントエンド技術。複数案件での実務経験あり",
            "- Vue 2 / Vue 3：以前の主なフロントエンドフレームワーク",
            "  - Options API / Composition API",
            "  - Vuex / Pinia",
            "",
            "## 実務経験",
            "- Docker / Docker Compose：開発環境",
            "- AWS：EC2の構築、ECSの運用とログ確認",
            "- Linux：日常的なコマンド操作とEC2サーバー構築",
            "- PostgreSQL：Railsを通じたアプリケーション開発",
            "- テスト：RSpec / Jest",
            "- CI/CD：GitHub Actions",
            "",
            "## その他の経験",
            "- AWS：S3 / Amplify / Route 53",
            "- Bash / Zsh：個人用スクリプトとシェル環境",
            "- PHP / Python：限定的な実務経験",
            "",
            "## セキュリティ学習",
            "- TryHackMeを使ったWebペネトレーションテスト",
            "- サービス列挙から権限昇格までの実践",
            "- 使用経験：Nmap、Burp Suite、Gobuster、ffuf、Hydra、Metasploit、",
            "  John the Ripper、Wireshark、SQLmap",
            "- kali-toolsを導入したKali Linux環境を構築",
            "  参照：~/Projects/kali-linux.url",
            "- 偵察作業を自動化し、確認用に実コマンドを出力するkali-toolsを開発",
            "  参照：~/Projects/kali-tools.url",
            "- 独自コマンドで利用するファイルを出力するreq-firefox-extensionを開発",
            "  参照：~/Projects/req-firefox-extension.url",
          ].join("\n"),
        }),
      }),
      Projects: directory({
        "README.md": localizedFile({ en: projectReadme("en"), ja: projectReadme("ja") }),
        ...Object.fromEntries(
          projects.map(({ name, url, startedOn }) => [
            name + ".url",
            { type: "url", url, listingDate: startedOn } satisfies FileNode,
          ]),
        ),
      }),
      Contact: directory({
        "README.md": localizedFile({
          en: [
            "# Contact",
            "github.url        https://github.com/batako",
            "tryhackme.url     https://tryhackme.com/p/batako",
            "hackthebox.url    https://profile.hackthebox.com/profile/019f706b-e8f0-7184-a186-10295f0c7a64",
            "rootme.url        https://www.root-me.org/batako",
            "pentesterlab.url  https://pentesterlab.com/profile/batako",
            "blog.url          https://log.batako.net",
          ].join("\n"),
          ja: [
            "# コンタクト",
            "github.url        https://github.com/batako",
            "tryhackme.url     https://tryhackme.com/p/batako",
            "hackthebox.url    https://profile.hackthebox.com/profile/019f706b-e8f0-7184-a186-10295f0c7a64",
            "rootme.url        https://www.root-me.org/batako",
            "pentesterlab.url  https://pentesterlab.com/profile/batako",
            "blog.url          https://log.batako.net",
          ].join("\n"),
        }),
        "github.url": { type: "url", url: "https://github.com/batako" },
        "tryhackme.url": {
          type: "url",
          url: "https://tryhackme.com/p/batako",
        },
        "hackthebox.url": {
          type: "url",
          url: "https://profile.hackthebox.com/profile/019f706b-e8f0-7184-a186-10295f0c7a64",
        },
        "rootme.url": {
          type: "url",
          url: "https://www.root-me.org/batako",
        },
        "pentesterlab.url": {
          type: "url",
          url: "https://pentesterlab.com/profile/batako",
        },
        "blog.url": { type: "url", url: "https://log.batako.net" },
      }),
      Pictures: directory({
        "dayan.png": portrait("dayan", "Dayan", "ダヤン", 218374, 500, 640, "2019-03-17"),
        "vanilla.png": portrait("vanilla", "Vanilla", "バニラ", 13340, 328, 420, "2019-05-08"),
        "maple.png": portrait("maple", "Maple", "メイプル", 19454, 328, 420, "2019-08-31"),
        "aru.png": portrait("aru", "Al", "アル", 15535, 328, 420, "2021-09-11"),
        "suguri.png": portrait("suguri", "Suguri", "スグリ", 12363, 328, 420, "2021-09"),
      }),
    }),
  }),
});

const shellRelease = `shell.batako.net v${version}`;

export const bootLines: BootLine[] = [
  { text: `BATKO SYSTEMS BIOS v${version}`, delay: 1100, tone: "brand" },
  { text: "Copyright (C) 2026 Batako Studio", delay: 1220, tone: "bios-dim" },
  { text: "", delay: 1320 },
  { text: "Firmware Core: SeaBIOS-compatible", delay: 1410, tone: "bios-dim" },
  { text: "System Model: B-01 VIRTUAL WORKSTATION", delay: 1510 },
  { text: "System Role: Public read-only console", delay: 1600 },
  { text: "CPU: QEMU Virtual CPU, 4 cores @ 3.40GHz", delay: 1720 },
  { text: "Memory Test: 16384 MB ................. OK", delay: 1810, tone: "bios-status" },
  { text: "SMBIOS 3.0 table ...................... Valid", delay: 1900 },
  { text: "ACPI tables ........................... Ready", delay: 1990 },
  { text: "PCI bus scan ......................... 07 devices", delay: 2080 },
  { text: "VGA adapter .......................... SeaVGABIOS", delay: 2170 },
  { text: "USB controller ....................... Initialized", delay: 2260 },
  { text: "Keyboard ............................. Detected", delay: 2350, tone: "bios-status" },
  { text: "Network: VirtIO NIC .................. Isolated", delay: 2470, tone: "bios-dim" },
  { text: "Block device: VirtIO VIRTUAL_DISK_01 128 GiB", delay: 2580 },
  { text: "Boot volume: /dev/vda1 ............... Read-only", delay: 2680 },
  { text: "RTC clock ............................ Synchronized", delay: 2780 },
  { text: "", delay: 2900 },
  { text: "POST complete. No errors detected.", delay: 3050, tone: "bios-status" },
  { text: "Boot device: VirtIO Block Device /dev/vda", delay: 3220 },
  { text: "", delay: 3320 },
  { text: "Booting from /dev/vda...", delay: 3660, tone: "loader" },
  { text: "Loading Linux 6.12.0-amd64 ........... done", delay: 3890, tone: "loader" },
  { text: "Loading initial ramdisk .............. done", delay: 4060, tone: "loader" },
  { text: "", delay: 4210 },
  { text: "[    0.000000] Linux version 6.12.0-amd64", delay: 4480, tone: "kernel" },
  { text: "[    0.000031] Command line: root=/dev/vda1 ro console=tty1", delay: 4570, tone: "kernel" },
  { text: "[    0.019824] x86: Booting SMP configuration", delay: 4660, tone: "kernel" },
  { text: "[    0.041337] smp: Brought up 4 vCPUs", delay: 4750, tone: "kernel" },
  { text: "[    0.086201] Memory: 15942M available", delay: 4840, tone: "kernel" },
  { text: "[    0.141882] ACPI: Interpreter enabled", delay: 4930, tone: "kernel" },
  { text: "[    0.205773] clocksource: Switched to tsc-early", delay: 5020, tone: "kernel" },
  { text: "[    0.282410] VFS: Disk quotas disabled", delay: 5110, tone: "kernel" },
  { text: "[    0.347105] virtio_net virtio0: interface initialized", delay: 5200, tone: "kernel" },
  { text: "[    0.419602] input: AT Translated Set 2 keyboard", delay: 5290, tone: "kernel" },
  { text: "[    0.501194] random: crng init done", delay: 5380, tone: "kernel" },
  { text: "[    0.571802] virtio_blk virtio1: [vda] 128 GiB", delay: 5470, tone: "kernel" },
  { text: "[    0.628410] EXT4-fs (vda1): mounted filesystem ro", delay: 5535, tone: "kernel" },
  { text: "[    0.731205] Run /sbin/init as init process", delay: 5600, tone: "kernel" },
  { text: "", delay: 5710 },
  { text: "[    1.018204] systemd 257 running in system mode", delay: 5940, tone: "kernel" },
  { text: "[  OK  ] Created slice system-getty.slice", delay: 6040, tone: "ok" },
  { text: "[  OK  ] Started Journal Service", delay: 6140, tone: "ok" },
  { text: "[  OK  ] Finished Load Kernel Modules", delay: 6240, tone: "ok" },
  { text: "[  OK  ] Finished Remount Root and Kernel File Systems", delay: 6440, tone: "ok" },
  { text: "[  OK  ] Reached target Local File Systems", delay: 6810, tone: "ok" },
  { text: "         Starting Create Static Device Nodes...", delay: 6920, tone: "dim" },
  { text: "[  OK  ] Finished Create Static Device Nodes", delay: 7030, tone: "ok" },
  { text: "         Starting Apply Kernel Variables...", delay: 7140, tone: "dim" },
  { text: "[  OK  ] Finished Apply Kernel Variables", delay: 7250, tone: "ok" },
  { text: "[  OK  ] Reached target System Initialization", delay: 7380, tone: "ok" },
  { text: "         Mounting /home/batako...", delay: 7460, tone: "dim" },
  { text: "[  OK  ] Mounted /home/batako (read-only)", delay: 7590, tone: "ok" },
  { text: "         Starting User Login Management...", delay: 7710, tone: "dim" },
  { text: "[  OK  ] Started User Login Management", delay: 7850, tone: "ok" },
  { text: "         Starting Permit User Sessions...", delay: 7970, tone: "dim" },
  { text: "[  OK  ] Finished Permit User Sessions", delay: 8230, tone: "ok" },
  { text: "[  OK  ] Started Console Font and Keymap", delay: 8350, tone: "ok" },
  { text: "[  OK  ] Started D-Bus System Message Bus", delay: 8580, tone: "ok" },
  { text: "[  OK  ] Enforced isolated network policy", delay: 8710, tone: "ok" },
  { text: "[  OK  ] Reached target Timers", delay: 8840, tone: "ok" },
  { text: "[  OK  ] Reached target Paths", delay: 8970, tone: "ok" },
  { text: "[  OK  ] Reached target Sockets", delay: 9100, tone: "ok" },
  { text: "[  OK  ] Reached target Multi-User System", delay: 9230, tone: "ok" },
  { text: "[  OK  ] Started Getty on tty1", delay: 9430, tone: "ok" },
  { text: "[  OK  ] Reached target Login Prompts", delay: 9560, tone: "ok" },
  { text: "         Startup finished in 9.812s.", delay: 10020, tone: "dim" },
];

function normalizePath(input: string, cwd: string) {
  const expanded = input.startsWith("~") ? `${HOME}${input.slice(1)}` : input;
  const source = expanded.startsWith("/") ? expanded : `${cwd}/${expanded}`;
  const parts: string[] = [];
  for (const part of source.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") parts.pop();
    else parts.push(part);
  }
  return `/${parts.join("/")}`;
}

function nodeAt(path: string): FileNode | null {
  if (path === "/") return vfs;
  let node: FileNode = vfs;
  for (const part of path.split("/").filter(Boolean)) {
    if (node.type !== "directory" || !node.children?.[part]) return null;
    node = node.children[part];
  }
  return node;
}

function completionParent(parentPart: string, cwd: string) {
  let path = parentPart.startsWith("/") ? "/" : cwd;
  let prefix = "";
  for (const part of parentPart.match(/[^/]+|\/+/g) ?? []) {
    if (part.startsWith("/")) {
      prefix += part;
    } else if (part === "~" && prefix === "") {
      path = HOME;
      prefix += part;
    } else if (part === "." || part === "..") {
      path = normalizePath(part, path);
      prefix += part;
    } else {
      const children = nodeAt(path)?.children ?? {};
      const folded = Object.keys(children).filter(
        (name) => name.toLowerCase() === part.toLowerCase(),
      );
      const canonical = Object.hasOwn(children, part) ? part : folded.length === 1 ? folded[0] : null;
      if (!canonical || children[canonical].type !== "directory") return null;
      path = normalizePath(canonical, path);
      prefix += canonical;
    }
  }
  const parent = nodeAt(path);
  return parent?.type === "directory" ? { parent, prefix } : null;
}

function nodeContent(node: FileNode | undefined, language: ContentLanguage) {
  return node?.localizedContent?.[language] ?? node?.content ?? node?.url ?? "[not configured]";
}

function displayPath(path: string) {
  if (path === HOME) return "~";
  if (path.startsWith(`${HOME}/`)) return `~${path.slice(HOME.length)}`;
  return path;
}

function tokenize(input: string) {
  const tokens: string[] = [];
  let token = "";
  let quote: "'" | '"' | null = null;
  let escaped = false;

  for (const char of input.trim()) {
    if (escaped) {
      token += char;
      escaped = false;
    } else if (char === "\\") {
      escaped = true;
    } else if (quote) {
      if (char === quote) quote = null;
      else token += char;
    } else if (char === "'" || char === '"') {
      quote = char;
    } else if (/\s/.test(char)) {
      if (token) tokens.push(token);
      token = "";
    } else {
      token += char;
    }
  }
  if (token) tokens.push(token);
  return tokens;
}

function treeLines(node: FileNode, prefix = ""): string[] {
  if (node.type !== "directory") return [];
  const entries = Object.entries(node.children ?? {});
  return entries.flatMap(([name, child], index) => {
    const last = index === entries.length - 1;
    const line = `${prefix}${last ? "└──" : "├──"} ${name}`;
    return [
      line,
      ...treeLines(child, `${prefix}${last ? "    " : "│   "}`),
    ];
  });
}

function lsEntrySize(node: FileNode) {
  if (node.type === "directory") return 4096;
  if (node.image) return node.image.size;
  return (node.localizedContent?.en ?? node.content ?? node.url ?? "").length;
}

const listingDateFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

function lsLongParts(name: string, node: FileNode) {
  const directoryCount = Object.values(node.children ?? {}).filter(
    (child) => child.type === "directory",
  ).length;
  const links = node.type === "directory" ? 2 + directoryCount : 1;
  const mode = node.type === "directory" ? "dr-xr-xr-x" : "-r--r--r--";
  const size = String(lsEntrySize(node)).padStart(6);
  const date = node.listingDate
    ? listingDateFormatter.formatToParts(new Date(node.listingDate)).map(({ type, value }) => {
      if (type === "day" && node.listingDate?.length === 7) return "??";
      return value.replace(",", "");
    }).join("")
    : "Jul 18  2026";
  return {
    name,
    prefix: `${mode} ${String(links).padStart(2)} batako batako ${size} ${date} `,
  };
}

function lsLongLine(name: string, node: FileNode) {
  const parts = lsLongParts(name, node);
  return `${parts.prefix}${parts.name}`;
}

export function Terminal() {
  const [resumeXSession] = useState(() =>
    typeof window !== "undefined" && isXSessionResume(window.location.search),
  );
  const [phase, setPhase] = useState<BootPhase>(
    resumeXSession ? "refresh-shell" : "power-off",
  );
  const [visibleBootLines, setVisibleBootLines] = useState<BootLine[]>([]);
  const [loginUser, setLoginUser] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [loginStep, setLoginStep] = useState<
    "waiting" | "username" | "password" | "authenticated"
  >("waiting");
  const [cwd, setCwd] = useState(HOME);
  const [input, setInput] = useState("");
  const [completionCandidates, setCompletionCandidates] = useState<CompletionCandidate[]>([]);
  const [selectedCompletion, setSelectedCompletion] = useState(0);
  const [outputs, setOutputs] = useState<Output[]>(() =>
    resumeXSession
      ? [{ id: 1, kind: "text", content: "X session terminated." }]
      : [],
  );
  const [history, setHistory] = useState<string[]>([]);
  const [historyIndex, setHistoryIndex] = useState(0);
  const [soundOn, setSoundOn] = useState(true);
  const [contentLanguage] = useState<ContentLanguage>(() =>
    typeof navigator === "undefined"
      ? "en"
      : detectContentLanguage(navigator.languages),
  );
  const [audioReady, setAudioReady] = useState(false);
  const [closed, setClosed] = useState(false);
  const [interactive, setInteractive] = useState(false);
  const [initialBootComplete, setInitialBootComplete] = useState(false);
  const [xSessionStarting, setXSessionStarting] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const cwdRef = useRef(HOME);
  const historyRef = useRef<string[]>([]);
  const completionOriginalInput = useRef("");
  const scrollRef = useRef<HTMLDivElement>(null);
  const followOutputRef = useRef(true);
  const forceScrollRef = useRef(false);
  const nextId = useRef(resumeXSession ? 2 : 1);
  const initialized = useRef(resumeXSession);
  const powerDisplayRef = useRef<HTMLSpanElement>(null);
  const powerAudioReady = useRef(false);
  const powerOnTimer = useRef<number | null>(null);
  const xNavigationTimer = useRef<number | null>(null);
  const pointerCommandTimers = useRef<number[]>([]);
  const pointerCommandBusy = useRef(false);
  const pointerOpenFrame = useRef<number | null>(null);
  const executeRef = useRef<(raw: string, onOpen?: (url: string) => void) => void>(() => {});
  const audioRef = useRef<RetroAudio | null>(null);
  const booted = phase === "shell";
  const bootTimelineStarted =
    !resumeXSession && phase !== "power-off" && phase !== "powering-on";

  if (audioRef.current === null) {
    audioRef.current = new RetroAudio();
  }

  const prompt = useMemo(
    () => `batako@workstation:${displayPath(cwd)}$`,
    [cwd],
  );

  useEffect(() => {
    if (!resumeXSession) return;
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${window.location.hash}`,
    );
    const timer = window.setTimeout(() => {
      setPhase("shell");
      setInteractive(true);
      setInitialBootComplete(true);
    }, 620);
    return () => window.clearTimeout(timer);
  }, [resumeXSession]);

  useEffect(
    () => () => {
      if (xNavigationTimer.current !== null) {
        window.clearTimeout(xNavigationTimer.current);
      }
      if (powerOnTimer.current !== null) {
        window.clearTimeout(powerOnTimer.current);
      }
      pointerCommandTimers.current.forEach(window.clearTimeout);
      if (pointerOpenFrame.current !== null) window.cancelAnimationFrame(pointerOpenFrame.current);
    },
    [],
  );

  useEffect(() => {
    window.localStorage.setItem("batako-sound", "on");

    let cancelled = false;
    const startAudio = async () => {
      if (cancelled || window.localStorage.getItem("batako-sound") === "off") {
        return;
      }
      const unlocked = await audioRef.current?.unlock();
      if (!cancelled && unlocked) {
        setAudioReady(true);
      }
    };
    const resumeFromInteraction = () => void startAudio();

    void startAudio();
    window.addEventListener("pointerdown", resumeFromInteraction);
    window.addEventListener("keydown", resumeFromInteraction);
    return () => {
      cancelled = true;
      window.removeEventListener("pointerdown", resumeFromInteraction);
      window.removeEventListener("keydown", resumeFromInteraction);
    };
  }, []);

  useEffect(() => {
    if (!bootTimelineStarted) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      const reducedTimers = [
        window.setTimeout(() => setVisibleBootLines(bootLines), 0),
        window.setTimeout(() => setPhase("refresh-login"), 500),
        window.setTimeout(() => {
          setLoginUser("batako");
          setLoginPassword("********");
          setLoginStep("authenticated");
          setPhase("login");
        }, 700),
        window.setTimeout(() => setPhase("refresh-shell"), 1400),
        window.setTimeout(() => setPhase("shell"), 1650),
      ];
      return () => reducedTimers.forEach(window.clearTimeout);
    }

    const timers = bootLines.map((line) =>
      window.setTimeout(
        () => setVisibleBootLines((current) => [...current, line]),
        line.delay,
      ),
    );
    timers.push(window.setTimeout(() => setPhase("refresh-login"), 10600));
    timers.push(window.setTimeout(() => setPhase("login"), 11300));
    timers.push(window.setTimeout(() => setLoginStep("username"), 11850));
    timers.push(
      ...Array.from("batako").map((_, index) =>
        window.setTimeout(
          () => setLoginUser("batako".slice(0, index + 1)),
          11950 + index * 78,
        ),
      ),
    );
    timers.push(window.setTimeout(() => setLoginStep("password"), 12550));
    timers.push(
      ...Array.from("********").map((_, index) =>
        window.setTimeout(
          () => setLoginPassword("********".slice(0, index + 1)),
          12650 + index * 62,
        ),
      ),
    );
    timers.push(window.setTimeout(() => setLoginStep("authenticated"), 13200));
    timers.push(window.setTimeout(() => setPhase("refresh-shell"), 13900));
    timers.push(window.setTimeout(() => setPhase("shell"), 14600));
    return () => timers.forEach(window.clearTimeout);
  }, [bootTimelineStarted]);

  useEffect(() => {
    if (phase !== "shell" || !interactive || closed) return;
    inputRef.current?.focus({ preventScroll: true });
  }, [closed, interactive, phase]);

  useEffect(() => {
    if (soundOn && audioReady && (loginUser || loginPassword)) {
      audioRef.current?.keyTap();
    }
  }, [audioReady, loginPassword, loginUser, soundOn]);

  useEffect(() => {
    if (soundOn && audioReady && loginStep === "authenticated") {
      audioRef.current?.enter();
    }
  }, [audioReady, loginStep, soundOn]);

  useEffect(() => {
    if (soundOn && audioReady && !interactive && input) {
      audioRef.current?.keyTap();
    }
  }, [audioReady, input, interactive, soundOn]);

  useEffect(() => {
    if (!booted || initialized.current) return;
    initialized.current = true;
    const command = "cat README.md";
    const timers = Array.from(command).map((_, index) =>
      window.setTimeout(
        () => setInput(command.slice(0, index + 1)),
        320 + index * 66,
      ),
    );
    timers.push(
      window.setTimeout(() => {
        if (soundOn) audioRef.current?.enter();
        setOutputs([
          {
            id: nextId.current++,
            kind: "command",
            content: command,
            prompt: "batako@workstation:~$",
          },
          {
            id: nextId.current++,
            kind: "text",
            content: nodeContent(
              vfs.children?.home.children?.batako.children?.["README.md"],
              contentLanguage,
            ),
          },
        ]);
        setInput("");
        setInteractive(true);
        setInitialBootComplete(true);
      }, 320 + command.length * 66 + 240),
    );
    return () => timers.forEach(window.clearTimeout);
  }, [booted, contentLanguage, soundOn]);

  useEffect(() => {
    const scroll = scrollRef.current;
    if (!scroll) return;
    const shouldFollow =
      !interactive || forceScrollRef.current || followOutputRef.current;
    forceScrollRef.current = false;
    if (!shouldFollow) return;

    followOutputRef.current = true;
    scroll.scrollTo({
      top: scroll.scrollHeight,
      behavior: booted || (
        phase === "boot" && !window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ) ? "smooth" : "auto",
    });
  }, [
    booted,
    completionCandidates,
    input,
    interactive,
    loginPassword,
    loginStep,
    loginUser,
    outputs,
    phase,
    visibleBootLines,
  ]);

  const append = useCallback(
    (
      kind: Output["kind"],
      content: ReactNode,
      commandPrompt?: string,
      listing?: ListingData,
    ) => {
      if (shouldPlayErrorTone(kind, soundOn)) audioRef.current?.error();
      setOutputs((current) => [
        ...current,
        { id: nextId.current++, kind, content, listing, prompt: commandPrompt },
      ]);
    },
    [soundOn],
  );

  const setSound = useCallback(async (value: boolean) => {
    if (value) {
      const unlocked = await audioRef.current?.unlock();
      if (!unlocked) return;
      setAudioReady(true);
    } else {
      audioRef.current?.suspend();
      setAudioReady(false);
    }
    setSoundOn(value);
    window.localStorage.setItem("batako-sound", value ? "on" : "off");
  }, []);

  function finishPowerOn() {
    if (powerOnTimer.current === null) return;
    window.clearTimeout(powerOnTimer.current);
    powerOnTimer.current = null;
    if (soundOn && powerAudioReady.current) {
      audioRef.current?.crtWake();
      audioRef.current?.startupBeep();
    }
    setPhase("boot");
  }

  async function powerOn() {
    if (phase !== "power-off") return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const display = powerDisplayRef.current;
    if (!reduced && display?.parentElement) {
      // Measure once; the CSS transform keeps the same layout until boot takes over.
      const from = display.getBoundingClientRect();
      const to = display.parentElement.getBoundingClientRect();
      if (from.width > 0 && from.height > 0) {
        display.style.setProperty("--power-zoom-x", `${to.left - from.left}px`);
        display.style.setProperty("--power-zoom-y", `${to.top - from.top}px`);
        display.style.setProperty("--power-zoom-scale-x", String(to.width / from.width));
        display.style.setProperty("--power-zoom-scale-y", String(to.height / from.height));
      }
    }
    setPhase("powering-on");
    // Reduced motion, test environments and interrupted transitions may not emit an event.
    powerOnTimer.current = window.setTimeout(finishPowerOn, reduced ? 120 : 1200);

    if (await audioRef.current?.unlock()) {
      powerAudioReady.current = true;
      setAudioReady(true);
    }
  }

  const execute = useCallback(
    (raw: string, onOpen?: (url: string) => void) => {
      forceScrollRef.current = true;
      const executionCwd = cwdRef.current;
      const executionPrompt = `batako@workstation:${displayPath(executionCwd)}$`;
      const trimmed = raw.trim();
      if (!trimmed) {
        append("command", "", executionPrompt);
        if (soundOn) audioRef.current?.enter();
        return;
      }

      append("command", trimmed, executionPrompt);
      if (soundOn) audioRef.current?.enter();
      const nextHistory = [...historyRef.current, trimmed];
      historyRef.current = nextHistory;
      setHistory(nextHistory);
      setHistoryIndex(nextHistory.length);

      if (/[|;&*?$><]/.test(trimmed)) {
        append("error", "shell syntax is not supported");
        return;
      }

      const expanded = shortcuts[trimmed] ?? trimmed;
      const [command, ...args] = tokenize(expanded);

      if (!COMMANDS.includes(command)) {
        append("error", `${command}: command not found`);
        return;
      }

      const targetPath = (value = ".") => normalizePath(value, executionCwd);

      switch (command) {
        case "help":
          append(
            "text",
            [
              "Shortcuts",
              "  profile   projects   skills   contact",
              "",
              "Commands",
              "  pwd  ls  cd  cat  tree  clear  history",
              "  date  echo  alias  startx  open  imgcat  exit",
              "",
              "Settings",
              "  sound",
            ].join("\n"),
          );
          break;
        case "pwd":
          append("text", executionCwd);
          break;
        case "ls": {
          const parsed = parseLsArguments(args);
          if (!parsed.ok) {
            append("error", parsed.error);
            break;
          }

          const { long, pathArg, showAll } = parsed;
          const resolvedPath = targetPath(pathArg);
          const node = nodeAt(resolvedPath);
          if (!node) append("error", `ls: ${pathArg}: No such file or directory`);
          else if (node.type !== "directory") {
            const parts = long ? lsLongParts(pathArg, node) : undefined;
            const content = long ? lsLongLine(pathArg, node) : pathArg;
            append("listing", content, undefined, {
              entries: [
                {
                  name: pathArg,
                  path: resolvedPath,
                  prefix: parts?.prefix,
                  type: node.type,
                  url: node.url,
                },
              ],
              long,
            });
          } else {
            const entries = Object.entries(node.children ?? {}).filter(
              ([name]) => showAll || !name.startsWith("."),
            );
            const parentPath = normalizePath("..", resolvedPath);
            if (showAll) {
              const parent = nodeAt(parentPath) ?? node;
              entries.unshift([".", node], ["..", parent]);
            }
            const listingEntries = entries.map(([name, child]) => {
              const path =
                name === "."
                  ? resolvedPath
                  : name === ".."
                    ? parentPath
                    : normalizePath(name, resolvedPath);
              return {
                name,
                path,
                prefix: long ? lsLongParts(name, child).prefix : undefined,
                type: child.type,
                url: child.url,
              } satisfies ListingEntry;
            });
            if (long) {
              const total = entries.reduce(
                (sum, [, child]) => sum + Math.max(1, Math.ceil(lsEntrySize(child) / 1024)),
                0,
              );
              append(
                "listing",
                [`total ${total}`, ...entries.map(([name, child]) => lsLongLine(name, child))].join(
                  "\n",
                ),
                undefined,
                { entries: listingEntries, long, total },
              );
            } else {
              append(
                "listing",
                entries.map(([name]) => name).join("  "),
                undefined,
                { entries: listingEntries, long },
              );
            }
          }
          break;
        }
        case "cd": {
          const destination = targetPath(args[0] ?? "~");
          const node = nodeAt(destination);
          if (!node) append("error", `cd: ${args[0]}: No such file or directory`);
          else if (node.type !== "directory")
            append("error", `cd: ${args[0]}: Not a directory`);
          else {
            cwdRef.current = destination;
            setCwd(destination);
          }
          break;
        }
        case "cat": {
          const arg = args[0];
          if (!arg) {
            append("error", "cat: missing operand");
            break;
          }
          const node = nodeAt(targetPath(arg));
          if (!node) append("error", `cat: ${arg}: No such file or directory`);
          else if (node.type === "directory")
            append("error", `cat: ${arg}: Is a directory`);
          else if (node.type === "image") append("text", "Binary file");
          else append("text", nodeContent(node, contentLanguage));
          break;
        }
        case "imgcat": {
          const arg = args[0];
          if (!arg || args.length !== 1) {
            append("error", "Usage: imgcat <image>");
            break;
          }
          const node = nodeAt(targetPath(arg));
          if (!node) append("error", "imgcat: " + arg + ": No such file or directory");
          else if (!node.image) append("error", "imgcat: " + arg + ": Not a supported image");
          else {
            append("text", (
              <Image
                className="terminal-portrait"
                src={node.image.src}
                alt={node.image.label[contentLanguage]}
                width={node.image.width}
                height={node.image.height}
                unoptimized
              />
            ));
          }
          break;
        }
        case "tree": {
          const arg = args[0] ?? ".";
          const node = nodeAt(targetPath(arg));
          if (!node) append("error", `tree: ${arg}: No such file or directory`);
          else if (node.type !== "directory") append("text", arg);
          else append("tree", [displayPath(targetPath(arg)), ...treeLines(node)].join("\n"));
          break;
        }
        case "clear":
          setOutputs([]);
          break;
        case "history":
          append(
            "text",
            nextHistory.map((item, index) => `${index + 1}  ${item}`).join("\n"),
          );
          break;
        case "date":
          append("text", new Date().toString());
          break;
        case "echo":
          append("text", args.join(" "));
          break;
        case "alias":
          append(
            "text",
            Object.entries(shortcuts)
              .map(([name, value]) => `${name}='${value}'`)
              .join("\n"),
          );
          break;
        case "sound": {
          const next = !soundOn;
          void setSound(next);
          append("text", `sound: ${next ? "on" : "off"}`);
          break;
        }
        case "startx":
          setXSessionStarting(true);
          xNavigationTimer.current = window.setTimeout(
            () => navigateCurrentTab(GUI_URL),
            620,
          );
          break;
        case "open": {
          const arg = args[0];
          if (!arg) {
            append("error", "open: missing operand");
            break;
          }
          const node = nodeAt(targetPath(arg));
          if (!node) append("error", `open: ${arg}: No such file or directory`);
          else if (node.type === "url" && node.url) {
            append("text", `Opening ${node.url}`);
            if (onOpen) onOpen(node.url);
            else window.open(node.url, "_blank", "noopener,noreferrer");
          } else if (node.type === "url") append("error", "open: URL not configured");
          else append("error", "open: unsupported file type");
          break;
        }
        case "exit":
          append("system", `logout\nDebian GNU/Linux 13 workstation tty1\n${shellRelease}`);
          setClosed(true);
          break;
      }
    },
    [append, contentLanguage, setSound, soundOn],
  );

  useEffect(() => {
    executeRef.current = execute;
  }, [execute]);

  const runPointerCommands = useCallback(
    async (commands: string[], onOpen?: (url: string) => void) => {
      if (pointerCommandBusy.current || pointerOpenFrame.current !== null || !interactive || closed) return;
      pointerCommandBusy.current = true;
      setInteractive(false);
      setCompletionCandidates([]);
      setSelectedCompletion(0);
      window.getSelection()?.removeAllRanges();

      const wait = (milliseconds: number) =>
        new Promise<void>((resolve) => {
          const timer = window.setTimeout(resolve, milliseconds);
          pointerCommandTimers.current.push(timer);
        });

      try {
        for (const command of commands) {
          setInput("");
          // Keep the link animation short enough to retain the click activation.
          const keyInterval = onOpen ? Math.min(42, 650 / Math.max(command.length, 1)) : 42;
          await wait(70);
          for (let index = 0; index < command.length; index += 1) {
            setInput(command.slice(0, index + 1));
            await wait(keyInterval);
          }
          await wait(100);
          if (onOpen) {
            flushSync(() => {
              setInput("");
              executeRef.current(command, onOpen);
            });
            const scroll = scrollRef.current;
            if (scroll) scroll.scrollTo({ top: scroll.scrollHeight, behavior: "instant" });
          } else {
            setInput("");
            executeRef.current(command);
          }
          await wait(140);
        }
      } finally {
        pointerCommandBusy.current = false;
        setInteractive(true);
      }
    },
    [closed, interactive],
  );

  const runPathAction = useCallback(
    (path: string) => {
      const commands =
        path === cwd
          ? ["ls -l"]
          : [`cd ${displayPath(path)}`, "ls -l"];
      void runPointerCommands(commands);
    },
    [cwd, runPointerCommands],
  );

  const runListingAction = useCallback(
    (entry: ListingEntry) => {
      if (entry.type === "directory") {
        runPathAction(entry.path);
        return;
      }

      const argument = displayPath(entry.path);
      if (entry.type === "url" && entry.url) {
        void runPointerCommands(["open " + argument], (url) => {
          // Allow the command output to paint before switching to the new tab.
          pointerOpenFrame.current = window.requestAnimationFrame(() => {
            pointerOpenFrame.current = window.requestAnimationFrame(() => {
              pointerOpenFrame.current = null;
              window.open(url, "_blank", "noopener,noreferrer");
            });
          });
        });
        return;
      }
      void runPointerCommands([(entry.type === "image" ? "imgcat " : "cat ") + argument]);
    },
    [runPathAction, runPointerCommands],
  );

  useEffect(() => {
    const focusFromKeyboard = (event: globalThis.KeyboardEvent) => {
      if (phase !== "shell" || !interactive || closed) return;
      if (document.activeElement === inputRef.current) return;
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.key.length !== 1
      ) {
        return;
      }

      const active = document.activeElement as HTMLElement | null;
      if (event.key === " " && active?.matches("a, button")) return;

      event.preventDefault();
      window.getSelection()?.removeAllRanges();
      forceScrollRef.current = true;
      setCompletionCandidates([]);
      setSelectedCompletion(0);
      setHistoryIndex(history.length);

      const element = inputRef.current;
      setInput((current) => {
        const start = element?.selectionStart ?? current.length;
        const end = element?.selectionEnd ?? start;
        const next = `${current.slice(0, start)}${event.key}${current.slice(end)}`;
        const caret = start + event.key.length;
        window.requestAnimationFrame(() => {
          inputRef.current?.focus({ preventScroll: true });
          inputRef.current?.setSelectionRange(caret, caret);
        });
        return next;
      });
    };

    window.addEventListener("keydown", focusFromKeyboard);
    return () => window.removeEventListener("keydown", focusFromKeyboard);
  }, [closed, history.length, interactive, phase]);

  function completeInput() {
    const tokens = input.split(/\s+/);
    const partial = tokens.at(-1) ?? "";
    if (tokens.length === 1) {
      const matches = [...COMMANDS, ...Object.keys(shortcuts)]
        .filter((item) => item.startsWith(partial))
        .sort();
      if (matches.length === 1) {
        setInput(`${matches[0]} `);
        setCompletionCandidates([]);
      }
      else if (matches.length > 1) {
        const prefix = commonPrefix(matches);
        if (prefix.length > partial.length) {
          setInput(prefix);
          setCompletionCandidates([]);
        } else {
          const candidates = matches.map((match) => ({
            label: match,
            value: `${match} `,
          }));
          completionOriginalInput.current = input;
          setCompletionCandidates(candidates);
          setSelectedCompletion(0);
          setInput(candidates[0].value);
        }
      } else setCompletionCandidates([]);
      return;
    }

    const slash = partial.lastIndexOf("/");
    const parentPart = slash >= 0 ? partial.slice(0, slash + 1) : "";
    const namePart = slash >= 0 ? partial.slice(slash + 1) : partial;
    const resolved = completionParent(parentPart, cwd);
    const children = resolved?.parent.children ?? {};
    const needle = namePart.toLowerCase();
    const candidates = Object.keys(children)
      .filter((name) => (namePart.startsWith(".") || !name.startsWith(".")) && name.toLowerCase().startsWith(needle))
      .sort()
      .map((name) => {
        const label = name + (children[name].type === "directory" ? "/" : "");
        const completedTokens = [...tokens];
        completedTokens[completedTokens.length - 1] = (resolved?.prefix ?? parentPart) + label;
        return { label, value: completedTokens.join(" ") };
      });

    if (candidates.length <= 1) {
      if (candidates.length === 1) setInput(candidates[0].value);
      setCompletionCandidates([]);
      return;
    }

    completionOriginalInput.current = input;
    setCompletionCandidates(candidates);
    setSelectedCompletion(0);
    setInput(candidates[0].value);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey &&
      (event.key.length === 1 || event.key === "Backspace" || event.key === "Delete")
    ) {
      forceScrollRef.current = true;
    }

    if (completionCandidates.length > 0) {
      if (event.key === "Tab" || event.key === "ArrowRight" || event.key === "ArrowDown") {
        event.preventDefault();
        const next = nextCompletionIndex(
          selectedCompletion,
          completionCandidates.length,
          event.shiftKey ? -1 : 1,
        );
        setSelectedCompletion(next);
        setInput(completionCandidates[next].value);
        return;
      }
      if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
        event.preventDefault();
        const next = nextCompletionIndex(selectedCompletion, completionCandidates.length, -1);
        setSelectedCompletion(next);
        setInput(completionCandidates[next].value);
        return;
      }
      if (event.key === "Enter") {
        event.preventDefault();
        setInput(completionCandidates[selectedCompletion].value);
        setCompletionCandidates([]);
        setSelectedCompletion(0);
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        setInput(completionOriginalInput.current);
        setCompletionCandidates([]);
        setSelectedCompletion(0);
        return;
      }
      setCompletionCandidates([]);
      setSelectedCompletion(0);
    }

    if (event.key === "Enter") {
      event.preventDefault();
      const value = input;
      setInput("");
      execute(value);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      const index = Math.max(0, historyIndex - 1);
      setHistoryIndex(index);
      setInput(history[index] ?? "");
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      const index = Math.min(history.length, historyIndex + 1);
      setHistoryIndex(index);
      setInput(history[index] ?? "");
    } else if (event.key === "Tab") {
      event.preventDefault();
      completeInput();
    } else if (event.ctrlKey && event.key.toLowerCase() === "l") {
      event.preventDefault();
      setOutputs([]);
    }
  }

  function handleConsoleClick(event: MouseEvent<HTMLElement>) {
    if (!interactive || closed) return;
    const target = event.target as HTMLElement;
    if (target.closest("a, button, input, [data-terminal-action]")) {
      return;
    }
    const selection = window.getSelection();
    if (selection && !selection.isCollapsed) return;
    inputRef.current?.focus({ preventScroll: true });
  }

  return (
    <main
      className={`os-screen os-${phase} ${phase === "power-off" || phase === "powering-on" ? "power-view" : "crt-active"} ${phase !== "power-off" && !initialBootComplete ? "boot-cursor-hidden" : ""}`}
      aria-label="Batako Studio workstation console"
      onClick={handleConsoleClick}
    >
      {phase === "power-off" || phase === "powering-on" ? (
        <button
          type="button"
          className="power-stage"
          onClick={() => void powerOn()}
          disabled={phase === "powering-on"}
          aria-label="電源を入れる"
        >
          <span className="power-chassis" aria-hidden="true">
            <span className="power-front-panel" />
            <span className="power-floppy-slot" />
            <span className="power-badge">
              <svg className="power-badge-banana" viewBox="0 0 24 24" aria-hidden="true">
                <g transform="translate(24 0) scale(-1 1)" stroke="#745022" strokeWidth="1.2" strokeLinejoin="round">
                  <path d="m16.9 7.2-.2-4.5 3.7-.8 1 5.1Z" fill="#6e5934" />
                  <path d="M17 6.7l4-1c3.3 8.4-3.3 16.2-12.1 16.2-3.4 0-6-1.3-7-3.5l1.4-1.7C10.3 18.5 16 13.1 17 6.7Z" fill="#f5c83f" />
                  <path d="M4.5 18.9c5.9 2.4 12-1.3 14.4-6.2" fill="none" stroke="#fff0a6" strokeLinecap="round" />
                </g>
              </svg>
            </span>
          </span>
          {phase === "powering-on" && (
            <svg className="power-speed-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" focusable="false">
              <path
                d="M72.5,41.4 94.0,43.6 M79.0,47.9 99.5,54.1 M77.0,48.8 95.5,55.6 M75.0,54.0 101.0,69.6 M73.0,55.1 97.0,71.9
                  M79.5,69.5 102.5,93.4 M74.4,72.6 93.0,98.2 M63.2,70.1 73.0,93.3 M55.1,67.7 60.8,100.0 M53.2,75.6 54.9,95.1
                  M48.8,73.2 47.8,101.8 M42.1,70.7 35.6,96.9 M35.1,68.3 17.1,103.7 M25.8,76.2 11.2,98.8 M21.5,67.5 5.0,84.0
                  M23.5,62.0 -0.5,82.9 M25.5,55.5 3.5,70.4 M27.5,49.0 -2.0,62.2 M21.0,44.6 2.0,48.3 M23.0,41.8 6.0,43.6
                  M25.0,37.3 0.5,35.5 M27.0,32.0 4.5,25.1 M20.5,27.1 -1.0,18.4 M22.5,21.1 3.0,8.5 M30.8,19.1 10.5,-1.9
                  M34.6,20.7 18.3,1.2 M36.5,15.6 30.0,4.3 M39.3,17.2 31.0,0.0 M44.6,18.7 40.4,3.1 M47.0,20.3 43.6,-1.2
                  M51.7,15.2 52.6,2.0 M53.9,16.8 57.3,-2.3 M57.9,18.3 64.7,0.8 M60.2,19.9 68.7,3.9 M61.8,21.4 76.6,-0.4
                  M72.6,16.4 86.3,2.7 M74.2,17.9 96.7,-1.6 M75.0,23.4 98.0,9.0 M73.0,31.5 94.0,24.7 M79.5,31.6 99.5,26.7
                  M77.5,36.1 95.5,34.2 M75.5,38.1 101.0,37.2"
                vectorEffect="non-scaling-stroke"
                strokeWidth="0.75"
                opacity="0.62"
              />
              <path d="M89.0,39.7 108.0,40.0 M89.0,57.2 110.7,67.3 M74.4,68.1 90.5,87.3 M64.6,86.8 71.3,108.8 M33.9,81.0 23.8,107.2 M14.9,65.5 -10.7,84.7 M16.5,49.2 -15.0,58.9 M8.8,31.0 -14.8,26.4 M20.9,14.6 3.3,-0.2 M40.4,12.7 31.2,-12.7 M57.7,12.1 63.8,-9.1 M85.1,12.5 101.9,-0.1 M93.3,31.4 111.1,28.2" vectorEffect="non-scaling-stroke" strokeWidth="0.8" opacity="0.35" />
              <path d="M80.4,44.9 106.0,49.9 M71.9,58.0 100.6,83.0 M72.0,77.1 88.5,105.7 M45.6,74.7 41.2,110.5 M29.7,65.0 5.7,95.7 M15.9,57.9 -11.2,72.9 M21.0,40.0 -13.0,41.2 M22.6,24.4 -1.2,11.8 M35.3,18.8 18.8,-3.9 M49.2,15.0 48.3,-9.0 M68.4,17.9 84.1,-0.2 M82.0,24.8 106.6,13.8" vectorEffect="non-scaling-stroke" strokeWidth="1.25" />
            </svg>
          )}
          <span
            className="power-display"
            ref={powerDisplayRef}
            aria-hidden="true"
            onTransitionEnd={(event) => {
              if (phase === "powering-on" && event.target === event.currentTarget && event.propertyName === "transform") {
                finishPowerOn();
              }
            }}
          >
            <span className="power-glass" />
            <span className="power-message">
              <span className="power-message-speaker">YUKI.N&gt;</span>
              <span className="power-message-ready">
                READY?<span className="power-message-cursor">_</span>
              </span>
            </span>
          </span>
        </button>
      ) : (
        <>
          <div className="crt-wake" aria-hidden="true" />
          {phase !== "shell" && (
            <svg className="crt-filter-definitions" width="0" height="0" aria-hidden="true">
              <defs>
                <filter id="crt-phosphor-screen" x="0%" y="0%" width="100%" height="100%" colorInterpolationFilters="sRGB">
                  {/* The red/green map is neutral at center and stronger toward the corners. */}
                  <feImage href="/images/crt-displacement.png" x="0%" y="0%" width="100%" height="100%" preserveAspectRatio="none" result="curvature" />
                  <feDisplacementMap in="SourceGraphic" in2="curvature" scale="22" xChannelSelector="R" yChannelSelector="G" result="warped" />
                  <feGaussianBlur in="warped" stdDeviation="0.85" result="halo" />
                  <feComponentTransfer in="halo" result="softHalo">
                    <feFuncA type="linear" slope="0.58" />
                  </feComponentTransfer>
                  <feMerge>
                    <feMergeNode in="softHalo" />
                    <feMergeNode in="warped" />
                  </feMerge>
                </filter>
              </defs>
            </svg>
          )}
          <div className="crt-phosphor-mask" aria-hidden="true" />
          <div className="scanlines" aria-hidden="true" />
          <div className="crt-instability" aria-hidden="true" />
          {xSessionStarting && <div className="screen-refresh" aria-hidden="true" />}
          <button
            type="button"
            className="sound-button"
            onClick={(event) => {
              event.stopPropagation();
              if (soundOn && !audioReady) {
                void setSound(true);
              } else {
                void setSound(!soundOn);
              }
            }}
            aria-label={
              soundOn && !audioReady
                ? "サウンドを開始"
                : soundOn
                  ? "サウンドをミュート"
                  : "サウンドをオン"
            }
          >
            [sound:{!soundOn ? "off" : audioReady ? "on" : "standby"}]
          </button>
        </>
      )}

      <div
        className="console-scroll"
        ref={scrollRef}
        onScroll={(event) => {
          const element = event.currentTarget;
          followOutputRef.current =
            element.scrollHeight - element.scrollTop - element.clientHeight <= 48;
        }}
      >
        {phase === "boot" && (
          <div className="boot-sequence" aria-live="polite">
            {visibleBootLines.map((line) => (
              <p
                className={`boot-line boot-${line.tone ?? "normal"}`}
                key={`${line.delay}-${line.text}`}
              >
                <BootText text={line.text} />
              </p>
            ))}
            {visibleBootLines.length > 0 && (
              <p className="boot-line boot-cursor-line" aria-hidden="true">
                <span className="block-cursor" />
              </p>
            )}
          </div>
        )}

        {(phase === "refresh-login" || phase === "refresh-shell") && (
          <div className="screen-refresh" aria-hidden="true" />
        )}

        {phase === "login" && (
          <div className="login-sequence" aria-live="polite">
            <p className="boot-line boot-brand">Debian GNU/Linux 13 workstation tty1</p>
            <p className="boot-line boot-dim">{shellRelease}</p>
            <p className="boot-line boot-login">
              workstation login: {loginUser}
              {loginStep === "username" && <TypingCursor />}
            </p>
            {(loginStep === "password" || loginStep === "authenticated") && (
              <p className="boot-line boot-login">
                Password: {loginPassword}
                {loginStep === "password" && <TypingCursor />}
              </p>
            )}
            {loginStep === "authenticated" && (
              <>
                <p className="boot-line">{"\u00a0"}</p>
                <p className="boot-line boot-ok">Authentication successful.</p>
                <p className="boot-line boot-dim">Starting user session...</p>
              </>
            )}
          </div>
        )}

        {phase === "shell" && (
          <div className="terminal-output" aria-live="polite">
            {outputs.map((output) => (
              <div className={`output-row output-${output.kind}`} key={output.id}>
                {output.prompt && (
                  <p className="command-line">
                    <Prompt
                      value={output.prompt}
                      onPathAction={interactive ? runPathAction : undefined}
                    />{" "}
                    <span>{output.content}</span>
                  </p>
                )}
                {!output.prompt && output.kind === "listing" && output.listing ? (
                  <ListingOutput listing={output.listing} onActivate={runListingAction} />
                ) : !output.prompt ? (
                  <pre>
                    {typeof output.content === "string" ? (
                      <LinkifiedText
                        text={output.content}
                        onPathActivate={interactive ? runListingAction : undefined}
                      />
                    ) : (
                      output.content
                    )}
                  </pre>
                ) : null}
              </div>
            ))}

            {!closed && (
              <div className="input-line">
                <Prompt
                  value={prompt}
                  onPathAction={interactive ? runPathAction : undefined}
                />
                <label className="sr-only" htmlFor="terminal-input">
                  コマンド入力
                </label>
                {interactive ? (
                  <input
                    id="terminal-input"
                    ref={inputRef}
                    value={input}
                    onChange={(event) => {
                      setInput(event.target.value);
                      setCompletionCandidates([]);
                      setSelectedCompletion(0);
                    }}
                    onKeyDown={handleKeyDown}
                    autoCapitalize="none"
                    autoComplete="off"
                    autoCorrect="off"
                    spellCheck={false}
                  />
                ) : (
                  <span className="auto-input" aria-busy="true">
                    {input}
                    <TypingCursor />
                  </span>
                )}
              </div>
            )}
            {interactive && completionCandidates.length > 0 && (
              <div className="completion-list" aria-live="polite" role="listbox">
                {completionCandidates.map((candidate, index) => (
                  <span
                    className={index === selectedCompletion ? "completion-candidate-active" : undefined}
                    aria-selected={index === selectedCompletion}
                    key={candidate.value}
                    role="option"
                  >
                    {candidate.label}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </main>
  );
}

function TypingCursor() {
  return <span className="inline-cursor" aria-hidden="true" />;
}

function Prompt({
  value,
  onPathAction,
}: {
  value: string;
  onPathAction?: (path: string) => void;
}) {
  const separator = value.indexOf(":");
  const identity = value.slice(0, separator);
  const displayedPath = value.slice(separator + 1, -1);
  const absolutePath = normalizePath(displayedPath, HOME);
  const relativeToHome =
    absolutePath === HOME || absolutePath.startsWith(`${HOME}/`);
  const relativeParts = relativeToHome
    ? absolutePath.slice(HOME.length).split("/").filter(Boolean)
    : absolutePath.split("/").filter(Boolean);
  const rootPath = relativeToHome ? HOME : "/";
  const rootLabel = relativeToHome ? "~" : "/";
  const segments = [
    { label: rootLabel, path: rootPath },
    ...relativeParts.map((part, index) => ({
      label: `${relativeToHome || index > 0 ? "/" : ""}${part}`,
      path: normalizePath(
        `${rootPath === "/" ? "" : rootPath}/${relativeParts.slice(0, index + 1).join("/")}`,
        HOME,
      ),
    })),
  ];

  return (
    <span className="prompt" aria-label={value}>
      <span className="prompt-user">{identity}</span>
      <span className="prompt-separator">:</span>
      <span className="prompt-path">
        {onPathAction
          ? segments.map((segment) => (
              <button
                type="button"
                className="terminal-action prompt-path-action"
                data-terminal-action
                key={segment.path}
                onClick={() => onPathAction(segment.path)}
                aria-label={
                  segment.path === absolutePath
                    ? `List ${displayPath(segment.path)}`
                    : `Open ${displayPath(segment.path)}`
                }
              >
                {segment.label}
              </button>
            ))
          : displayedPath}
        $
      </span>
    </span>
  );
}
