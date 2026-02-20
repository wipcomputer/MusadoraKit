#!/usr/bin/env node

/**
 * wip-music-api CLI
 * Agent-native music middleware
 * 
 * Usage:
 *   music search <query> [--service apple|spotify] [--type songs|albums|artists] [--limit N]
 *   music play <query> [--by artist] [--service apple|spotify]
 *   music library recent [--days N] [--service apple|spotify]
 *   music library add <track-id> [--service apple|spotify]
 *   music playlist create <name> [--tracks id1,id2,...] [--service apple|spotify]
 *   music playlist list [--service apple|spotify]
 *   music identify --audio <file> | --image <file>
 *   music setup
 */

import { parseArgs } from 'node:util';
import { resolve } from 'node:path';
import { readFileSync, existsSync } from 'node:fs';

const CONFIG_PATH = resolve(process.env.HOME, '.config/wip-music/config.json');

function loadConfig() {
  if (existsSync(CONFIG_PATH)) {
    return JSON.parse(readFileSync(CONFIG_PATH, 'utf8'));
  }
  return { defaultService: 'apple', appleMusic: {}, spotify: {} };
}

async function getAdapter(service, config) {
  if (service === 'apple') {
    const { AppleMusicAdapter } = await import('./adapters/apple-music.mjs');
    return new AppleMusicAdapter(config.appleMusic);
  } else if (service === 'spotify') {
    const { SpotifyAdapter } = await import('./adapters/spotify.mjs');
    return new SpotifyAdapter(config.spotify);
  }
  throw new Error(`Unknown service: ${service}`);
}

async function main() {
  const args = process.argv.slice(2);
  const command = args[0];
  const subcommand = args[1];
  const config = loadConfig();

  // Parse --service flag, default to config
  const serviceIdx = args.indexOf('--service');
  const service = serviceIdx > -1 ? args[serviceIdx + 1] : config.defaultService;

  try {
    switch (command) {
      case 'search': {
        const query = args.slice(1).filter(a => !a.startsWith('--')).join(' ');
        const typeIdx = args.indexOf('--type');
        const types = typeIdx > -1 ? args[typeIdx + 1] : 'songs';
        const limitIdx = args.indexOf('--limit');
        const limit = limitIdx > -1 ? parseInt(args[limitIdx + 1]) : 10;

        const adapter = await getAdapter(service, config);
        const results = await adapter.search({ query, types: types.split(','), limit });
        console.log(JSON.stringify(results, null, 2));
        break;
      }

      case 'play': {
        const query = args.slice(1).filter(a => !a.startsWith('--')).join(' ');
        const byIdx = args.indexOf('--by');
        const artist = byIdx > -1 ? args[byIdx + 1] : undefined;

        const adapter = await getAdapter(service, config);
        const result = await adapter.play({ query, artist });
        console.log(JSON.stringify(result, null, 2));
        break;
      }

      case 'library': {
        const adapter = await getAdapter(service, config);
        if (subcommand === 'recent') {
          const daysIdx = args.indexOf('--days');
          const days = daysIdx > -1 ? parseInt(args[daysIdx + 1]) : 7;
          const results = await adapter.library.recent({ days });
          console.log(JSON.stringify(results, null, 2));
        } else if (subcommand === 'add') {
          const trackId = args[2];
          const result = await adapter.library.add({ tracks: [trackId] });
          console.log(JSON.stringify(result, null, 2));
        } else if (subcommand === 'list') {
          const results = await adapter.library.list({ limit: 25 });
          console.log(JSON.stringify(results, null, 2));
        }
        break;
      }

      case 'playlist': {
        const adapter = await getAdapter(service, config);
        if (subcommand === 'create') {
          const name = args[2];
          const tracksIdx = args.indexOf('--tracks');
          const tracks = tracksIdx > -1 ? args[tracksIdx + 1].split(',') : [];
          const result = await adapter.playlists.create({ name, tracks });
          console.log(JSON.stringify(result, null, 2));
        } else if (subcommand === 'list') {
          const results = await adapter.playlists.list();
          console.log(JSON.stringify(results, null, 2));
        }
        break;
      }

      case 'identify': {
        const audioIdx = args.indexOf('--audio');
        const imageIdx = args.indexOf('--image');
        if (audioIdx > -1) {
          console.log('Audio identification — routing to Music Wizard (not yet implemented)');
        } else if (imageIdx > -1) {
          console.log('Image identification — routing to Music Wizard (not yet implemented)');
        }
        break;
      }

      case 'setup': {
        console.log('wip-music-api setup');
        console.log('Interactive setup not yet implemented.');
        console.log(`Config location: ${CONFIG_PATH}`);
        break;
      }

      default:
        console.log(`wip-music-api — agent-native music middleware

Commands:
  music search <query>           Search for music
  music play <query>             Play a track
  music library recent           Recently played
  music library add <id>         Add to library
  music playlist create <name>   Create playlist
  music playlist list            List playlists
  music identify --audio <file>  Identify audio (Music Wizard)
  music identify --image <file>  Identify cover art (Music Wizard)
  music setup                    Configure services

Flags:
  --service apple|spotify        Choose service (default: ${config.defaultService})
  --type songs,albums,artists    Search types
  --limit N                      Result limit
  --by <artist>                  Filter by artist
`);
    }
  } catch (err) {
    console.error(`Error: ${err.message}`);
    process.exit(1);
  }
}

main();
