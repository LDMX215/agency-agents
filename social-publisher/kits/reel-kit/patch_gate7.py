#!/usr/bin/env python3
"""
Remplace la publication PlugKit de reel-kit (porte 7) par social-publisher,
notre serveur MCP maison. Idempotent : relancer ne change rien.

    python3 patch_gate7.py ~/reel-kit
"""
import pathlib
import re
import sys

MARK = "<!-- patched-by-social-publisher -->"

GATE7 = """### Gate 7 with social-publisher

social-publisher (our in-house MCP server) is connected to the agent. It publishes through the official
Instagram, Facebook Pages and YouTube APIs. The calls, in order:

1. `list_accounts` -> the connected accounts and their `accountId`. A network is missing? `connect_account`
   gives the official sign-in link; the user signs in themselves in their browser. Never ask for a password.
2. `create_post` with `text` (the caption the user approved), `mediaPath` = the absolute path of
   `renders/<slug>.mp4`, and one destination per account (`accountId`, plus `text` when the caption differs).
   YouTube needs `title` and `privacy`, chosen by the user. Instagram cannot be scheduled through the API;
   Facebook (10 minutes to 29 days ahead) and YouTube accept `scheduledFor` (ISO 8601 with a timezone).
   Fix every error it returns with `update_post` until `ready` is true.
3. Show the draft (one line per network: caption start, file, date, visibility) and wait for the user's "ok".
4. `publish_post` with `postId` and the `revision` of the draft that was shown. A changed draft is refused.
5. `get_post` a minute or two later: status and link per network. Retry a failed destination with
   `publish_post` and its `destinationId`, once the error is read and fixed.
6. A keyword call to action ("comment KEYWORD"): social-publisher has no comment-to-DM automation yet. Ask
   the user to set the auto-reply in Instagram **before** the post goes live, or drop the keyword.

Nothing is uploaded or published without the user's explicit "ok" on the caption, the keyword and the date.

"""


def patch(path: pathlib.Path) -> bool:
    s = path.read_text(encoding="utf-8")
    if MARK in s:
        return False
    s = s.replace(
        "For gate 7, the user connects PlugKit's MCP server from their PlugKit dashboard (MCP page); confirm\n"
        "it with a `whoami` call before any publication step.",
        "For gate 7, the user connects social-publisher (our in-house MCP server, see its README); confirm\n"
        "it with a `list_accounts` call before any publication step.",
    )
    s = s.replace("Publication through PlugKit's MCP server, see below.", "Publication through social-publisher, see below.")
    s, n = re.subn(r"### Gate 7 with PlugKit\n.*?(?=## Files of a project)", GATE7, s, flags=re.S)
    if n != 1:
        raise SystemExit(f"{path}: section « Gate 7 with PlugKit » introuvable, reel-kit a changé")
    path.write_text(s.rstrip("\n") + "\n\n" + MARK + "\n", encoding="utf-8")
    return True


def main() -> None:
    root = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else ".").expanduser()
    for name in ("AGENTS.md", "CLAUDE.md"):
        if (root / name).is_symlink():
            print(f"lien     {name} (suit {(root / name).resolve().name})")
            continue
        print(("patché   " if patch(root / name) else "déjà ok  ") + name)
    readme = root / "README.md"
    r = readme.read_text(encoding="utf-8")
    r = r.replace("publication goes through PlugKit.", "publication goes through social-publisher (in-house MCP server).")
    r = re.sub(
        r"\*\*3\. Connect PlugKit,\*\*.*?Skip this step if you only want the edit and will publish by hand\.",
        "**3. Connect social-publisher,** our in-house MCP server, so the agent can publish for you (see its README).\n"
        "Skip this step if you only want the edit and will publish by hand.",
        r,
        flags=re.S,
    )
    readme.write_text(r, encoding="utf-8")
    setup = root / "setup.sh"
    s = setup.read_text(encoding="utf-8")
    s = re.sub(r'echo "PlugKit \(gate 7\):[^\n]*"', 'echo "social-publisher (gate 7): add our in-house MCP server to your agent (see its README)."', s)
    setup.write_text(s, encoding="utf-8")


if __name__ == "__main__":
    main()
