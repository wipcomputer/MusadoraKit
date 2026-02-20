/**
 * Apple Music REST API Adapter
 * 
 * Uses the Apple Music API directly — no Swift, no MusicKit, no Xcode.
 * Pure HTTP REST calls with JWT developer token auth.
 * 
 * Auth:
 *   1. Developer token: JWT signed with your Apple Music Key (from Apple Developer portal)
 *   2. User token: MusicKit JS user authorization (for personal library access)
 * 
 * API Base: https://api.music.apple.com/v1
 * 
 * Docs: https://developer.apple.com/documentation/applemusicapi
 */

const API_BASE = 'https://api.music.apple.com/v1';

export class AppleMusicAdapter {
  constructor(config = {}) {
    this.developerToken = config.developerToken || process.env.APPLE_MUSIC_DEVELOPER_TOKEN;
    this.userToken = config.userToken || process.env.APPLE_MUSIC_USER_TOKEN;
    this.storefront = config.storefront || 'us';
    
    this.library = {
      recent: (opts) => this.getRecentlyPlayed(opts),
      add: (opts) => this.addToLibrary(opts),
      list: (opts) => this.getLibrary(opts),
    };
    
    this.playlists = {
      create: (opts) => this.createPlaylist(opts),
      list: () => this.listPlaylists(),
      addTracks: (opts) => this.addTracksToPlaylist(opts),
    };
  }

  async _request(path, opts = {}) {
    const url = path.startsWith('http') ? path : `${API_BASE}${path}`;
    const headers = {
      'Authorization': `Bearer ${this.developerToken}`,
      'Content-Type': 'application/json',
    };
    if (this.userToken) {
      headers['Music-User-Token'] = this.userToken;
    }

    const res = await fetch(url, {
      ...opts,
      headers: { ...headers, ...opts.headers },
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Apple Music API ${res.status}: ${text}`);
    }
    return res.json();
  }

  // === SEARCH ===

  async search({ query, types = ['songs'], limit = 10 }) {
    const typeMap = {
      songs: 'songs',
      albums: 'albums', 
      artists: 'artists',
      playlists: 'playlists',
    };
    const apiTypes = types.map(t => typeMap[t] || t).join(',');
    const data = await this._request(
      `/catalog/${this.storefront}/search?term=${encodeURIComponent(query)}&types=${apiTypes}&limit=${limit}`
    );
    return this._normalizeSearchResults(data);
  }

  // === PLAY ===

  async play({ query, artist }) {
    // Search for the track first
    const searchQuery = artist ? `${query} ${artist}` : query;
    const results = await this.search({ query: searchQuery, types: ['songs'], limit: 1 });
    if (results.songs && results.songs.length > 0) {
      const song = results.songs[0];
      return {
        action: 'play',
        service: 'apple-music',
        track: song,
        // Apple Music doesn't have a direct "play" API endpoint for REST
        // Playback requires MusicKit JS or native MusicKit
        // Return the deep link instead
        url: song.url,
        note: 'Open this URL to play in Apple Music, or use MusicKit for programmatic playback',
      };
    }
    return { action: 'play', error: 'No results found' };
  }

  // === LIBRARY ===

  async getRecentlyPlayed({ days = 7, limit = 25 } = {}) {
    const data = await this._request(`/me/recent/played?limit=${limit}`);
    return this._normalizeLibraryResults(data);
  }

  async addToLibrary({ tracks = [] }) {
    const ids = tracks.map(id => ({ id, type: 'songs' }));
    await this._request('/me/library', {
      method: 'POST',
      body: JSON.stringify({ data: ids }),
    });
    return { success: true, added: tracks.length };
  }

  async getLibrary({ type = 'songs', limit = 25 } = {}) {
    const data = await this._request(`/me/library/${type}?limit=${limit}`);
    return this._normalizeLibraryResults(data);
  }

  // === PLAYLISTS ===

  async createPlaylist({ name, tracks = [], description = '' }) {
    const body = {
      attributes: {
        name,
        description,
      },
      relationships: {
        tracks: {
          data: tracks.map(id => ({ id, type: 'songs' })),
        },
      },
    };
    const data = await this._request('/me/library/playlists', {
      method: 'POST',
      body: JSON.stringify(body),
    });
    return data;
  }

  async listPlaylists() {
    const data = await this._request('/me/library/playlists?limit=25');
    return this._normalizePlaylistResults(data);
  }

  async addTracksToPlaylist({ id, tracks = [] }) {
    const body = {
      data: tracks.map(trackId => ({ id: trackId, type: 'songs' })),
    };
    await this._request(`/me/library/playlists/${id}/tracks`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
    return { success: true, added: tracks.length };
  }

  // === CATALOG ===

  async getAlbum(id) {
    return this._request(`/catalog/${this.storefront}/albums/${id}`);
  }

  async getArtist(id) {
    return this._request(`/catalog/${this.storefront}/artists/${id}`);
  }

  async getCharts({ types = ['songs'], limit = 25 } = {}) {
    const apiTypes = types.join(',');
    return this._request(`/catalog/${this.storefront}/charts?types=${apiTypes}&limit=${limit}`);
  }

  // === NORMALIZE ===

  _normalizeSearchResults(data) {
    const results = {};
    if (data.results?.songs?.data) {
      results.songs = data.results.songs.data.map(s => ({
        id: s.id,
        name: s.attributes.name,
        artist: s.attributes.artistName,
        album: s.attributes.albumName,
        duration: s.attributes.durationInMillis,
        url: s.attributes.url,
        artwork: s.attributes.artwork?.url?.replace('{w}x{h}', '300x300'),
        service: 'apple-music',
      }));
    }
    if (data.results?.albums?.data) {
      results.albums = data.results.albums.data.map(a => ({
        id: a.id,
        name: a.attributes.name,
        artist: a.attributes.artistName,
        trackCount: a.attributes.trackCount,
        url: a.attributes.url,
        artwork: a.attributes.artwork?.url?.replace('{w}x{h}', '300x300'),
        service: 'apple-music',
      }));
    }
    if (data.results?.artists?.data) {
      results.artists = data.results.artists.data.map(a => ({
        id: a.id,
        name: a.attributes.name,
        url: a.attributes.url,
        service: 'apple-music',
      }));
    }
    return results;
  }

  _normalizeLibraryResults(data) {
    if (!data.data) return [];
    return data.data.map(item => ({
      id: item.id,
      type: item.type,
      name: item.attributes?.name,
      artist: item.attributes?.artistName,
      album: item.attributes?.albumName,
      service: 'apple-music',
    }));
  }

  _normalizePlaylistResults(data) {
    if (!data.data) return [];
    return data.data.map(p => ({
      id: p.id,
      name: p.attributes?.name,
      description: p.attributes?.description?.standard,
      trackCount: p.attributes?.trackCount,
      service: 'apple-music',
    }));
  }
}
