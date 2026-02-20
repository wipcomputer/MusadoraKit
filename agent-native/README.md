# wip-music-api

**Agent-native music middleware.** The Karpathy layer for music.

Any agent, any harness. Search, play, library, playlists — one interface, multiple backends.

```bash
music search "Otis Redding Glory of Love"
music play "The Glory of Love" --by "Otis Redding"
music playlist create "Sacred Threads" --tracks [...]
music library recent --days 7
music identify --audio track.mp3
music identify --image album-cover.jpg
```

Your agent doesn't need to know which service. It just talks to `music`.

## Architecture

```
wip-music-api/
├── src/
│   ├── cli.mjs                 ← unified `music` command
│   ├── router.mjs              ← routes to correct adapter
│   ├── adapters/
│   │   ├── apple-music.mjs     ← Apple Music REST API
│   │   └── spotify.mjs         ← Spotify Web API
│   ├── auth/
│   │   ├── apple-token.mjs     ← JWT developer token generation
│   │   └── spotify-oauth.mjs   ← Spotify OAuth flow
│   └── utils/
│       ├── normalize.mjs       ← normalize responses across services
│       └── cache.mjs           ← local response cache
├── config/
│   └── default.json            ← default service, preferences
├── package.json
└── SKILL.md                    ← OpenClaw/LDM OS skill definition
```

## Adapters

### Apple Music (`apple-music.mjs`)

Uses the [Apple Music REST API](https://developer.apple.com/documentation/applemusicapi) directly. No Swift, no MusicKit framework, no Xcode. Pure HTTP.

**Auth:** JWT developer token (generated from Apple Developer key) + user music token for personal library access.

- Search catalog (songs, albums, artists, playlists)
- Get catalog resources (album details, artist discography)
- User library (add, list, recently played)
- Playlists (create, add tracks, list)
- Recommendations
- Charts

**Key:** Apple Developer Music Key → stored in 1Password → developer token JWT generated locally.

### Spotify (`spotify.mjs`)

Uses the [Spotify Web API](https://developer.spotify.com/documentation/web-api). REST, well-documented, agent-friendly.

**Auth:** OAuth 2.0 (PKCE or client credentials) → refresh token stored in 1Password.

- Search (tracks, albums, artists, playlists)
- Player (play, pause, skip, queue, devices)
- Library (save, list, recently played)
- Playlists (create, add tracks, list)
- Recommendations (seed-based)
- Audio features (tempo, energy, danceability)

## Unified Interface

Every adapter implements the same interface:

```javascript
// Search
adapter.search({ query, types, limit })

// Play
adapter.play({ track, album, playlist, device })

// Library
adapter.library.recent({ days })
adapter.library.add({ tracks })
adapter.library.list({ type, limit })

// Playlists
adapter.playlists.create({ name, tracks, description })
adapter.playlists.list()
adapter.playlists.addTracks({ id, tracks })

// Identify (routes to Music Wizard)
adapter.identify({ audio, image })
```

The router picks the adapter based on config or explicit `--service` flag. Results are normalized to a common format regardless of source.

## Why This Exists

Karpathy said: "99% of products/services still don't have an AI-native CLI yet."

Apple Music doesn't. Spotify barely does. An agent that wants to play music has to reverse-engineer APIs, handle OAuth flows, parse inconsistent responses.

This is the middleware that makes music agent-native. The first adapter in the LDM OS stack. The pattern we create here becomes the template for every service after it.

## Part of WIP Music

This is a component of [WIP Music](https://github.com/wipcomputer), the player. WIP Music also includes:

- **Music creation** (ACE-Step — open source, local, prompt-to-song)
- **Music Wizard** (identification — covers, audio, samples)
- **Attribution** (LYLA — the settlement layer, creation-time compensation)

wip-music-api is the playback and library layer. The sensors and actuators.

## Setup

```bash
# Clone
git clone https://github.com/wipcomputer/wip-music-api.git
cd wip-music-api
npm install

# Configure (interactive)
npx music setup
# → asks for Apple Developer key path or 1Password reference
# → asks for Spotify client ID or 1Password reference
# → sets default service

# Test
npx music search "Daft Punk"
```

## License

MIT

---

*WIP.computer — Learning Dreaming Machines.*
*"99% of products don't have an AI-native CLI. Let's fix that." — inspired by @karpathy*
