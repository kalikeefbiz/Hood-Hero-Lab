# Dialogue art in the Reservoir host

`queryStreetConversation` returns the default `speaker` for the current
street target. `queryLocation` returns the same default speaker data on each
entry in `characters`. Character prompts and encounter actions expose the
speaker for their current beat. Existing action labels, costs, requirements,
response help text and commands retain their meanings.

`DialogueSpeaker` contains `characterId`, `name`, `expression` and
`portrait`. The portrait has `path`, `alt`, `width` and `height`. Use
`artURL(portrait.path)` from `src/ui/characterArt.ts` for the Pages base path.
A canonical speaker can have a null portrait. A missing street target has a
null speaker.

When displaying a current encounter line, use the action's `line` and
`speaker` together. Re-query after a reply, a speaker switch, or a presence
change. Replace the artwork when the path changes and clear it when the
current speaker or portrait is null. Use the character view's default speaker
only when showing a greeting or other prompt without a current line.

`groupPortrait` on the Gabriel's Angels aftermath action is the authorized
trio illustration. `speaker` still names the member delivering that line and
resolves their individual portrait. The legacy portrait component and the
Reservoir contracts use the same encounter expression resolution.
