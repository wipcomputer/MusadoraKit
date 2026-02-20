/**
 * Spotify Web API Adapter
 * 
 * Uses the Spotify Web API. REST, well-documented.
 * 
 * Auth:
 *   OAuth 2.0 — client credentials for catalog, authorization code for user library/playback.
 *   Refresh token stored in 1Password.
 * 
 * API Base: https://api.spotify.com/v1
 * 
 * Docs: https://developer.spotify.com/documentation/web-api
 */

const API_BASE = 'https://api.spotify.com/v1';
const AUTH_URL = 'https://accounts.spotify.com/api/token';

export class SpotifyAdapter {
  constructor(config = {}) {
    this.clientId = config.clientId || process.env.SPOTIFY_CLIENT_ID;
    this.clientSecret = config.clientSecret || process.env.SPOTIFY_CLIENT_SECRET;
    this.refreshToken = config.refreshToken || process.env.SPOTIFY_REFRESH_TOKEN;
    this.accessToken = config.accessToken || null;
    this.market = config.market || 'US';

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

  async _ensureToken() {
    if (this.accessToken) return;
    
    if (this.refreshToken) {
      // Use refresh token
      const params = new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: this.refreshToken,
        client_id: this.clientId,
        client_secret: this.clientSecret,
      });
      const res = await fetch(AUTH_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: params.toString(),
      });
      const data = await res.json();
      this.accessToken = data.access_token;
    } else {
      // Client credentials (catalog only, no user data)
      const basic = Buffer.from(`${this.clientId}:${this.clientSecret}`).toString('base64');
      const res = await fetch(AUTH_URL, {
        method: 'POST',
        headers: {
          'Authorization': `Basic ${basic}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: 'grant_type=client_credentials',
      });
      const data = await res.json();
      this.accessToken = data.access_token;
    }
  }

  async _request(path, opts = {}) {
    await this._ensureToken();
    const url = path.startsWith('http') ? path : `${API_BASE}${path}`;
    const res = await fetch(url, {
      ...opts,
      headers: {
        'Authorization': `Bearer ${this.accessToken}`,
        'Content-Type': 'application/json',
        ...opts.headers,
      },
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Spotify API ${res.status}: ${text}`);
    }
    
    if (res.status === 204) return {};
    return res.json();
  }

  // === SEARCH ===

  async search({ query, types = ['track'], limit = 10 }) {
    const typeMap = { songs: 'track', albums: 'album', artists: 'artist', playlists: 'playlist' };
    const apiTypes = types.map(t => typeMap[t] || t).join(',');
    const data = await this._request(
      `/search?q=${encodeURIComponent(query)}&type=${apiTypes}&limit=${limit}&market=${this.market}`
    );
    return this._normalizeSearchResults(data);
  }

  // === PLAY ===

  async play({ query, artist, device }) {
    const searchQuery = artist ? `${query} artist:${artist}` : query;
    const results = await this.search({ query: searchQuery, types: ['songs'], limit: 1 });
    
    if (results.songs && results.songs.length > 0) {
      const song = results.songs[0];
      try {
        // Try to play on active device
        await this._request('/me/player/play', {
          method: 'PUT',
          body: JSON.stringify({ uris: [`spotify:track:${song.id}`] }),
        });
        return { action: 'play', service: 'spotify', track: song, playing: true };
      } catch (e) {
        // No active device — return the URI
        return {
          action: 'play',
          service: 'spotify',
          track: song,
          url: song.url,
          uri: `spotify:track:${song.id}`,
          note: 'No active Spotify device. Open this URL or URI to play.',
        };
      }
    }
    return { action: 'play', error: 'No results found' };
  }

  // === LIBRARY ===

  async getRecentlyPlayed({ days = 7, limit = 25 } = {}) {
    const data = await this._request(`/me/player/recently-played?limit=${limit}`);
    if (!data.items) return [];
    return data.items.map(item => ({
      id: item.track.id,
      name: item.track.name,
      artist: item.track.artists.map(a => a.name).join(', '),
      album: item.track.album.name,
      playedAt: item.played_at,
      service: 'spotify',
    }));
  }

  async addToLibrary({ tracks = [] }) {
    await this._request(`/me/tracks?ids=${tracks.join(',')}`, { method: 'PUT' });
    return { success: true, added: tracks.length };
  }

  async getLibrary({ type = 'tracks', limit = 25 } = {}) {
    const data = await this._request(`/me/${type}?limit=${limit}`);
    if (!data.items) return [];
    return data.items.map(item => {
      const track = item.track || item;
      return {
        id: track.id,
        name: track.name,
        artist: track.artists?.map(a => a.name).join(', '),
        album: track.album?.name,
        service: 'spotify',
      };
    });
  }

  // === PLAYLISTS ===

  async createPlaylist({ name, tracks = [], description = '' }) {
    // Get user ID first
    const me = await this._request('/me');
    const playlist = await this._request(`/users/${me.id}/playlists`, {
      method: 'POST',
      body: JSON.stringify({ name, description, public: false }),
    });
    
    if (tracks.length > 0) {
      await this.addTracksToPlaylist({ id: playlist.id, tracks });
    }
    
    return {
      id: playlist.id,
      name: playlist.name,
      url: playlist.external_urls.spotify,
      service: 'spotify',
    };
  }

  async listPlaylists() {
    const data = await this._request('/me/playlists?limit=25');
    if (!data.items) return [];
    return data.items.map(p => ({
      id: p.id,
      name: p.name,
      description: p.description,
      trackCount: p.tracks.total,
      url: p.external_urls.spotify,
      service: 'spotify',
    }));
  }

  async addTracksToPlaylist({ id, tracks = [] }) {
    const uris = tracks.map(t => t.startsWith('spotify:') ? t : `spotify:track:${t}`);
    await this._request(`/playlists/${id}/tracks`, {
      method: 'POST',
      body: JSON.stringify({ uris }),
    });
    return { success: true, added: tracks.length };
  }

  // === EXTRAS ===

  async getAudioFeatures(trackId) {
    return this._request(`/audio-features/${trackId}`);
  }

  async getDevices() {
    const data = await this._request('/me/player/devices');
    return data.devices || [];
  }

  // === NORMALIZE ===

  _normalizeSearchResults(data) {
    const results = {};
    if (data.tracks?.items) {
      results.songs = data.tracks.items.map(t => ({
        id: t.id,
        name: t.name,
        artist: t.artists.map(a => a.name).join(', '),
        album: t.album.name,
        duration: t.duration_ms,
        url: t.external_urls.spotify,
        artwork: t.album.images?.[0]?.url,
        service: 'spotify',
      }));
    }
    if (data.albums?.items) {
      results.albums = data.albums.items.map(a => ({
        id: a.id,
        name: a.name,
        artist: a.artists.map(ar => ar.name).join(', '),
        trackCount: a.total_tracks,
        url: a.external_urls.spotify,
        artwork: a.images?.[0]?.url,
        service: 'spotify',
      }));
    }
    if (data.artists?.items) {
      results.artists = data.artists.items.map(a => ({
        id: a.id,
        name: a.name,
        url: a.external_urls.spotify,
        service: 'spotify',
      }));
    }
    return results;
  }
}
