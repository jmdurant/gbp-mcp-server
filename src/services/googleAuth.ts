/**
 * Google OAuth Authentication Service
 */

import { google } from 'googleapis';
import { getConfig } from '../utils/config.js';
import { logger } from '../utils/logger.js';
import { GOOGLE_API } from '../utils/constants.js';
import { loadTokens, saveTokens } from '../utils/tokenStorage.js';
import type { GoogleOAuthTokens, AuthState } from '../types/index.js';
import { OAuthAttempt } from '../utils/oauthAttempt.js';

export class GoogleAuthService {
    private config = getConfig();
    private oauth2Client: any;
    private tokens: GoogleOAuthTokens | null = null;
    private pendingAttempt: OAuthAttempt | null = null;
    
    constructor() {
        this.oauth2Client = new google.auth.OAuth2(
            this.config.googleClientId,
            this.config.googleClientSecret,
            this.config.googleRedirectUri
        );
        
        // Load stored tokens if available
        const storedTokens = loadTokens();
        if (storedTokens) {
            this.tokens = storedTokens;
            this.oauth2Client.setCredentials({
                access_token: storedTokens.access_token,
                refresh_token: storedTokens.refresh_token,
                expiry_date: storedTokens.expires_at
            });
            logger.info('✅ Loaded stored authentication tokens');
        } else {
            logger.warn('⚠️  No stored tokens found. Run: node authenticate.js');
        }
        
        // Set up token refresh handling. On an auto-refresh Google returns a
        // new access_token + expiry_date but usually no refresh_token, so keep
        // the existing one. Persist every refresh so restarts don't re-refresh.
        this.oauth2Client.on('tokens', (tokens: any) => {
            this.tokens = {
                ...this.tokens,
                ...tokens,
                refresh_token: tokens.refresh_token || this.tokens?.refresh_token,
                expires_at: tokens.expiry_date
                    || (this.tokens?.expires_at ?? Date.now() + 3600000)
            } as GoogleOAuthTokens;
            saveTokens(this.tokens);
            logger.debug('Tokens refreshed and saved');
        });
    }
    
    /**
     * Generate the authorization URL for OAuth flow
     */
    getAuthUrl(): string {
        this.pendingAttempt = new OAuthAttempt();
        return this.oauth2Client.generateAuthUrl({
            access_type: 'offline',
            scope: GOOGLE_API.SCOPES,
            state: this.pendingAttempt.state,
            code_challenge: this.pendingAttempt.challenge,
            code_challenge_method: 'S256',
            prompt: 'consent'
        });
    }
    
    /**
     * Handle the OAuth callback and exchange code for tokens
     */
    async handleCallback(code: string, state?: string): Promise<GoogleOAuthTokens> {
        try {
            if (!this.pendingAttempt) throw new Error('No pending OAuth attempt');
            const exchange = this.pendingAttempt.consume(code, state);
            const { tokens } = await this.oauth2Client.getToken(exchange);
            
            this.tokens = {
                access_token: tokens.access_token,
                refresh_token: tokens.refresh_token,
                scope: tokens.scope,
                token_type: tokens.token_type || 'Bearer',
                expires_in: tokens.expiry_date ? Math.floor((tokens.expiry_date - Date.now()) / 1000) : 3600,
                expires_at: tokens.expiry_date || (Date.now() + 3600000)
            };
            
            this.oauth2Client.setCredentials(tokens);
            
            logger.info('OAuth authentication successful');
            return this.tokens;
            
        } catch (error) {
            logger.error('OAuth callback error:', error);
            throw new Error('Failed to exchange authorization code for tokens');
        }
    }
    
    /**
     * Get the current authentication state
     */
    getAuthState(): AuthState {
        return {
            isAuthenticated: !!this.tokens && this.isTokenValid(),
            tokens: this.tokens || undefined
        };
    }
    
    /**
     * Check if the current token is valid (not expired)
     */
    private isTokenValid(): boolean {
        if (!this.tokens) return false;
        return Date.now() < this.tokens.expires_at;
    }
    
    /**
     * Get the authenticated OAuth2 client for making API calls
     */
    getAuthenticatedClient(): any {
        // Require tokens, but an expired access token is fine as long as we
        // hold a refresh token — the googleapis client auto-refreshes on the
        // next API call (and fires the 'tokens' event we persist below).
        if (!this.tokens || (!this.isTokenValid() && !this.tokens.refresh_token)) {
            throw new Error('Not authenticated or token expired');
        }

        return this.oauth2Client;
    }
    
    /**
     * Refresh the access token if needed
     */
    async refreshTokenIfNeeded(): Promise<void> {
        if (!this.tokens) {
            throw new Error('No tokens available');
        }
        
        if (this.isTokenValid()) {
            return; // Token is still valid
        }
        
        if (!this.tokens.refresh_token) {
            throw new Error('No refresh token available');
        }
        
        try {
            const { credentials } = await this.oauth2Client.refreshAccessToken();
            
            this.tokens = {
                ...this.tokens,
                access_token: credentials.access_token!,
                expires_in: credentials.expiry_date ? Math.floor((credentials.expiry_date - Date.now()) / 1000) : 3600,
                expires_at: credentials.expiry_date || (Date.now() + 3600000)
            };
            
            logger.debug('Access token refreshed');
            
        } catch (error) {
            logger.error('Token refresh error:', error);
            throw new Error('Failed to refresh access token');
        }
    }
    
    /**
     * Revoke the current tokens and clear authentication
     */
    async logout(): Promise<void> {
        this.pendingAttempt = null;
        if (this.tokens?.access_token) {
            try {
                await this.oauth2Client.revokeCredentials();
            } catch (error) {
                logger.warn('Error revoking tokens:', error);
            }
        }
        
        this.tokens = null;
        this.oauth2Client.setCredentials({});
        logger.info('User logged out');
    }
}
