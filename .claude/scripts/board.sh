#!/usr/bin/env bash
# board.sh — every write to the shared board on `main`, safe when several sessions work at the same time.
#
# The board (work/ on main) is edited in a small detached checkout, `.claude/worktrees/board` inside the session's own
# checkout (only work/ is checked out), so no session has to switch its checkout to `main` or write outside its folder.
# A push that loses the race is replayed on the new main. Never forces, never writes outside work/.
# Bash 3.2, git >= 2.25; no python/node.
#
#   board.sh sync [--discard]            board checkout = latest origin/main; prints its path. --discard drops unsaved edits
#   board.sh commit -m MSG [options]     commit the edits made under <board>/work and push them to main
#       --row ID=STATE[:ATTEMPTS]          set a work/backlog.md row (repeatable; use this, do not edit rows by hand)
#       --reserve BATCH                    first commit of a new batch: refuse when the batch limit is reached or one of its
#                                          tickets is in another open batch
#       --claim ID [--batch BATCH]         refuse when ticket ID is in an open batch other than BATCH
#   board.sh overlaps BATCH              planned files / migrations shared with other open batches (one per line)
#   board.sh worktree --new | BATCH      new batch: next free id; or the existing batch's checkout. Prints "<id> <path>"
#   board.sh remove BATCH                remove a finished batch's checkouts (refuses when they have uncommitted changes)
#
# Exit codes: 0 ok · 2 usage/setup · 3 no such board row · 4 someone else changed the same lines (edits saved as a patch;
# sync, redo them, commit again) · 5 batch limit reached · 6 ticket reserved by another open batch · 7 push failed
set -eu

die() { code="$1"; shift; echo "board.sh: $*" >&2; exit "$code"; }

TOP="$(git rev-parse --show-toplevel 2>/dev/null)" || die 2 "run inside the project repository"
COMMON="$(cd "$(git rev-parse --git-common-dir)" && pwd)"
MAIN="$(dirname "$COMMON")"
WTS="$MAIN/.claude/worktrees"
CONFIG=".claude/loop.config.md"

case "$TOP" in
  */.claude/worktrees/board) BOARD="$TOP" ;; # called from inside the board checkout
  *) BOARD="$TOP/.claude/worktrees/board" ;;
esac

valid_batch() { printf '%s' "$1" | grep -Eq '^[0-9]{4}-[0-9]{2}-[0-9]{2}-[0-9]{1,3}$' || die 2 "bad batch id '$1' (YYYY-MM-DD-n)"; }
valid_id() { printf '%s' "$1" | grep -Eq '^[A-Za-z][A-Za-z0-9]*-[0-9]+(\.[0-9]+)*[a-z]?$' || die 2 "bad ticket id '$1'"; }

# Sessions share the remote-tracking ref, so two fetches can collide on its lock: retry.
fetch() {
  i=1
  while ! git -C "$MAIN" fetch -q origin +refs/heads/main:refs/remotes/origin/main 2>"$TMP/fetch"; do
    [ "$i" -lt 5 ] || { cat "$TMP/fetch" >&2; die 7 "cannot fetch origin main"; }
    i=$((i + 1)); sleep 1
  done
}

exclude() {
  mkdir -p "$WTS" "$(dirname "$BOARD")" "$COMMON/info"
  grep -qx '/.claude/worktrees/' "$COMMON/info/exclude" 2>/dev/null || printf '\n/.claude/worktrees/\n' >> "$COMMON/info/exclude"
}

show() { git -C "$MAIN" show "origin/main:$1" 2>/dev/null || true; }
config() { # $1 setting name → its first `value` in loop.config.md on main
  show "$CONFIG" | tr -d '\r' | sed -n "s/^- $1: *\`\([^\`]*\)\`.*/\1/p" | head -n 1
}

# Batch file (stdin) → "ID<TAB>state<TAB>x|-" per row of "## Tickets" (x = plan approved).
batch_rows() {
  tr -d '\r' | awk '
    /^## / { on = ($0 ~ /^## Tickets/); hdr = 0; next }
    on && /^\|/ {
      line = $0; gsub(/\\\|/, "\001", line); n = split(line, c, "|")
      for (i = 1; i <= n; i++) gsub(/^[ \t]+|[ \t]+$/, "", c[i])
      if (!hdr) { for (i = 1; i <= n; i++) col[c[i]] = i; hdr = 1; next }
      id = c[col["ID"]]
      if (id ~ /^[A-Za-z][A-Za-z0-9]*-[0-9]/) {
        ok = (("Plan approved" in col) && c[col["Plan approved"]] ~ /^\[[xX]\]/) ? "x" : "-"
        st = ("State" in col) ? c[col["State"]] : ""
        printf "%s\t%s\t%s\n", id, (st == "" ? "-" : st), ok
      }
    }'
}
batch_open() { # stdin: batch file; true unless Phase is DONE
  ! tr -d '\r' | sed -n 's/^| *Phase *| *\([^|]*\)|.*/\1/p' | head -n 1 | grep -Eiq '^DONE'
}
# Open batches on main other than $1, one id per line.
other_batches() {
  git -C "$MAIN" ls-tree --name-only origin/main work/batches/ | sed -n 's|^work/batches/\(.*\)\.md$|\1|p' | while read -r b; do
    [ "$b" != "$1" ] || continue
    if show "work/batches/$b.md" | batch_open; then echo "$b"; fi
  done
}

# Fails (6) when a ticket listed in file $2 is in an open batch other than $1.
check_reserved() {
  other_batches "$1" > "$TMP/others"
  while read -r b; do
    show "work/batches/$b.md" | batch_rows | cut -f1 > "$TMP/theirs"
    hit="$(grep -Fxf "$2" "$TMP/theirs" | tr '\n' ' ' || true)"
    [ -z "$hit" ] || { echo "board.sh: reserved by open batch $b: $hit" >&2; return 6; }
  done < "$TMP/others"
}

cmd_sync() {
  fetch; exclude
  if [ ! -e "$BOARD/.git" ]; then
    [ ! -e "$BOARD" ] || die 2 "$BOARD exists but is not a git checkout"
    # -f: also re-creates a checkout whose folder was deleted by hand.
    git -C "$MAIN" worktree add -q -f --detach --no-checkout "$BOARD" origin/main >&2 || die 2 "cannot create $BOARD"
    git -C "$BOARD" sparse-checkout set --no-cone '/work/' >&2 || die 2 "sparse-checkout failed (git >= 2.25 needed)"
    git -C "$BOARD" checkout -q --detach origin/main
  fi
  if [ -n "$(git -C "$BOARD" status --porcelain)" ]; then
    [ "$1" = "--discard" ] || die 2 "$BOARD has uncommitted board edits: commit them, or sync --discard"
    git -C "$BOARD" reset -q --hard; git -C "$BOARD" clean -fdq
  fi
  git -C "$BOARD" checkout -q --detach origin/main
  echo "$BOARD"
}

# Undo a refused commit: keep the edits as a patch, go back to main.
back_out() {
  if [ -n "$CONTENT" ]; then
    patch="$(cd "$BOARD" && cd "$(git rev-parse --git-dir)" && pwd)/board-rejected.patch"
    git -C "$BOARD" show "$CONTENT" > "$patch"
    echo "board.sh: nothing was pushed; your edits are in $patch" >&2
  fi
  git -C "$BOARD" reset -q --hard origin/main
}

set_row() { # $1 id, $2 state, $3 attempts ("" = keep)
  f="$BOARD/work/backlog.md"
  [ -f "$f" ] || return 3
  awk -v id="$1" -v st="$2" -v att="$3" -v today="$(date +%Y-%m-%d)" '
    function trim(s) { gsub(/^[ \t]+|[ \t\r]+$/, "", s); return s }
    {
      raw = $0
      if (raw !~ /^[ \t]*\|/) { hdr = 0; print; next }
      gsub(/\\\|/, "\001", raw); n = split(raw, c, "|")
      if (!hdr) {
        split("", col); for (i = 1; i <= n; i++) col[trim(c[i])] = i
        hdr = (("ID" in col) && ("State" in col)) ? 1 : 2; print; next
      }
      if (hdr == 1 && trim(c[col["ID"]]) == id) {
        c[col["State"]] = " " st " "
        if (att != "" && ("Attempts" in col)) c[col["Attempts"]] = " " att " "
        if ("Updated" in col) c[col["Updated"]] = " " today " "
        out = c[1]; for (i = 2; i <= n; i++) out = out "|" c[i]
        gsub(/\001/, "\\|", out); print out; found = 1; next
      }
      print
    }
    END { exit found ? 0 : 3 }' "$f" > "$TMP/backlog" || return 3
  cat "$TMP/backlog" > "$f"
}

cmd_commit() {
  MSG="" ROWS="" RESERVE="" CLAIM="" BATCH=""
  while [ $# -gt 0 ]; do
    [ $# -ge 2 ] || die 2 "missing value for $1"
    case "$1" in
      -m) MSG="$2" ;;
      --row) printf '%s' "$2" | grep -Eq '^[A-Za-z][A-Za-z0-9.]*-[0-9][A-Za-z0-9.]*=[A-Z_]+(:[0-9]+)?$' || die 2 "bad --row '$2' (ID=STATE[:ATTEMPTS])"
             ROWS="$ROWS $2" ;;
      --reserve) valid_batch "$2"; RESERVE="$2" ;;
      --claim) valid_id "$2"; CLAIM="$2" ;;
      --batch) valid_batch "$2"; BATCH="$2" ;;
      *) die 2 "unknown argument: $1" ;;
    esac
    shift 2
  done
  [ -n "$MSG" ] || die 2 "commit needs -m"
  [ -e "$BOARD/.git" ] || die 2 "no board checkout: run board.sh sync first"

  CONTENT=""
  bad="$(git -C "$BOARD" status --porcelain -- . ':(exclude)work')"
  [ -z "$bad" ] || die 2 "the board holds only work/; refusing: $bad"
  git -C "$BOARD" add -A work
  if ! git -C "$BOARD" diff --cached --quiet; then
    git -C "$BOARD" commit -q -m "$MSG" || die 2 "git commit failed (hook?); the edits are still in $BOARD"
    CONTENT="$(git -C "$BOARD" rev-parse HEAD)"
  fi
  [ -n "$CONTENT$ROWS" ] || { echo "board.sh: nothing to commit"; return 0; }

  try=1
  while :; do
    fetch
    base="$(git -C "$MAIN" rev-parse origin/main)"
    if [ -n "$CONTENT" ]; then
      git -C "$BOARD" checkout -q --detach "$CONTENT"
      if ! git -C "$BOARD" rebase -q "$base" >"$TMP/rebase" 2>&1; then
        git -C "$BOARD" rebase --abort >/dev/null 2>&1 || true
        grep '^CONFLICT' "$TMP/rebase" >&2 || true
        back_out; exit 4
      fi
    else
      git -C "$BOARD" checkout -q --detach "$base"
    fi

    if [ -n "$RESERVE" ]; then
      own="$BOARD/work/batches/$RESERVE.md"
      [ -f "$own" ] || { back_out; die 2 "work/batches/$RESERVE.md does not exist"; }
      max="$(config 'Parallel batches')"
      printf '%s' "$max" | grep -Eq '^[1-9][0-9]*$' || max=1
      other_batches "$RESERVE" > "$TMP/open"
      if [ "$(grep -c . "$TMP/open" || true)" -ge "$max" ]; then
        back_out; die 5 "batch limit reached (Parallel batches: $max); open: $(tr '\n' ' ' < "$TMP/open")"
      fi
      batch_rows < "$own" | cut -f1 > "$TMP/ids"
      [ -s "$TMP/ids" ] || { back_out; die 2 "$RESERVE lists no tickets"; }
      check_reserved "$RESERVE" "$TMP/ids" || { back_out; exit 6; }
    fi
    if [ -n "$CLAIM" ]; then
      echo "$CLAIM" > "$TMP/ids"
      check_reserved "$BATCH" "$TMP/ids" || { back_out; exit 6; }
    fi

    for r in $ROWS; do
      v="${r#*=}"; a=""
      case "$v" in *:*) a="${v#*:}"; v="${v%%:*}" ;; esac
      set_row "${r%%=*}" "$v" "$a" || { back_out; die 3 "no row for ${r%%=*} in work/backlog.md"; }
    done
    git -C "$BOARD" add -A work
    if ! git -C "$BOARD" diff --cached --quiet; then
      if [ -n "$CONTENT" ] && [ "$(git -C "$BOARD" rev-parse HEAD)" != "$base" ]; then
        git -C "$BOARD" commit -q --amend --no-edit
      else
        git -C "$BOARD" commit -q -m "$MSG"
      fi || { git -C "$BOARD" reset -q --hard; back_out; die 2 "git commit failed (hook?)"; }
    fi
    head="$(git -C "$BOARD" rev-parse HEAD)"
    [ "$head" != "$base" ] || { echo "board.sh: main already has this"; return 0; }

    if git -C "$BOARD" push -q origin HEAD:refs/heads/main 2>"$TMP/push"; then break; fi
    fetch
    # The push may have landed even when git reported an error (e.g. a lock on the tracking ref).
    if git -C "$MAIN" merge-base --is-ancestor "$head" origin/main; then break; fi
    if [ "$(git -C "$MAIN" rev-parse origin/main)" = "$base" ] && ! grep -Eqi 'cannot lock ref|failed to update ref|incorrect old value' "$TMP/push"; then
      cat "$TMP/push" >&2; back_out; die 7 "push refused although main did not move (rights, network or a server rule)"
    fi
    [ "$try" -lt 8 ] || { cat "$TMP/push" >&2; back_out; die 7 "lost the race 8 times; try again"; }
    sleep $((RANDOM % 3 + 1)); try=$((try + 1))
  done
  echo "board.sh: pushed $(git -C "$BOARD" rev-parse --short HEAD) to main: $MSG"
}

# Batch file (stdin) → "ID<TAB>path" per file listed in "## Planned files".
planned() {
  tr -d '\r`' | awk '
    /^## / { on = ($0 ~ /^## Planned files/); next }
    on && /^\|/ {
      split($0, c, "|"); id = c[2]; gsub(/[ \t]/, "", id)
      if (id !~ /^[A-Za-z][A-Za-z0-9]*-[0-9]/) next
      gsub(/<br *\/?>/, ",", c[3]); m = split(c[3], p, ",")
      for (i = 1; i <= m; i++) { gsub(/^[ \t]+|[ \t]+$/, "", p[i]); if (p[i] ~ /[A-Za-z0-9]/) printf "%s\t%s\n", id, p[i] }
    }'
}
migration_ids() { # stdin: planned lines → IDs with a file under a migration path
  while IFS='	' read -r id p; do
    set -f
    # shellcheck disable=SC2254
    for g in $MIGRATIONS; do case "/$p" in $g|/$g) echo "$id"; break ;; esac; done
    set +f
  done | sort -u
}
row_ok() { awk -F'\t' -v id="$2" '$1 == id { print $3; exit }' "$1"; }

cmd_overlaps() {
  valid_batch "$1"; fetch
  own="$BOARD/work/batches/$1.md"
  if [ -f "$own" ]; then cat "$own"; else show "work/batches/$1.md"; fi > "$TMP/own"
  [ -s "$TMP/own" ] || die 2 "batch $1 not found"
  MIGRATIONS="$(config 'Migration paths' | tr ',' ' ')"
  [ -n "$MIGRATIONS" ] || MIGRATIONS='**/migrations/**'
  planned < "$TMP/own" > "$TMP/mine"; migration_ids < "$TMP/mine" > "$TMP/mymig"; batch_rows < "$TMP/own" > "$TMP/myrows"
  other_batches "$1" > "$TMP/others"
  while read -r b; do
    show "work/batches/$b.md" > "$TMP/other"
    batch_rows < "$TMP/other" > "$TMP/rows"
    awk -F'\t' '$2 !~ /^(MERGED|SKIPPED|LEFT OUT)/ { print $1 }' "$TMP/rows" > "$TMP/live"
    planned < "$TMP/other" | awk -F'\t' 'NR == FNR { live[$1]; next } $1 in live' "$TMP/live" - > "$TMP/theirs"
    awk -F'\t' -v b="$b" 'NR == FNR { t[$2] = t[$2] " " b ":" $1; next } $2 in t { print "FILE " $1 " " $2 t[$2] }' "$TMP/theirs" "$TMP/mine"
    migration_ids < "$TMP/theirs" > "$TMP/theirmig"
    while read -r m; do
      while read -r o; do
        # An approved plan goes first; otherwise the lower batch id does.
        a="$(row_ok "$TMP/myrows" "$m")"; c="$(row_ok "$TMP/rows" "$o")"
        low="$(printf '%s\n%s\n' "$1" "$b" | sort -t- -k1,1n -k2,2n -k3,3n -k4,4n | head -n 1)"
        if [ "$a" = "$c" ]; then [ "$low" = "$1" ] && turn="first" || turn="wait"
        elif [ "$a" = "x" ]; then turn="first"
        else turn="wait"; fi
        echo "MIGRATION $m $b:$o $turn"
      done < "$TMP/theirmig"
    done < "$TMP/mymig"
  done < "$TMP/others"
}

cmd_worktree() {
  fetch; exclude
  if [ "$1" = "--new" ]; then
    day="$(date +%Y-%m-%d)"; n=1
    while :; do
      id="$day-$n"; w="$WTS/batch-$id"
      if [ ! -e "$w" ] && ! git -C "$MAIN" cat-file -e "origin/main:work/batches/$id.md" 2>/dev/null \
         && mkdir "$w" 2>/dev/null; then break; fi # mkdir is atomic: two sessions never get the same id here
      n=$((n + 1)); [ "$n" -lt 100 ] || die 2 "no free batch id for $day"
    done
  else
    valid_batch "$1"; id="$1"; w="$WTS/batch-$id"
    if [ -e "$w/.git" ]; then echo "$id $w"; return 0; fi
  fi
  git -C "$MAIN" worktree add -q -f --detach "$w" origin/main >&2 || { rmdir "$w" 2>/dev/null || true; die 2 "cannot create $w"; }
  echo "$id $w"
}

cmd_remove() {
  valid_batch "$1"
  cd "$MAIN"
  for w in "$WTS/batch-$1/.claude/worktrees/board" "$WTS/batch-$1"; do
    [ -e "$w/.git" ] || continue
    git worktree remove "$w" || die 2 "$w was kept"
    echo "removed $w"
  done
}

TMP="$(mktemp -d "${TMPDIR:-/tmp}/spacem-board.XXXXXX")"; trap 'rm -rf "$TMP"' EXIT
CMD="${1:-}"; [ $# -eq 0 ] || shift
case "$CMD" in
  sync) cmd_sync "${1:-}" ;;
  commit) cmd_commit "$@" ;;
  overlaps|worktree|remove) [ $# -eq 1 ] || die 2 "$CMD needs one argument"; "cmd_$CMD" "$1" ;;
  -h|--help|"") sed -n '2,20p' "$0" ;;
  *) die 2 "unknown command: $CMD" ;;
esac
