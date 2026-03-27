import fetchMock from 'jest-fetch-mock';
import { ExtendedJWT, refreshAccessToken } from '@/lib/auth/authOptions';

jest.mock('node-fetch', () => require('jest-fetch-mock'));

jest.mock('@next-auth/dgraph-adapter', () => ({
    DgraphAdapter: jest.fn().mockImplementation(() => ({
    }))
}));

describe('refreshAccessToken', () => {
    beforeEach(() => {
        process.env.GOOGLE_CLIENT_ID = 'test_client_id';
        process.env.GOOGLE_CLIENT_SECRET = 'test_client_secret';
        jest.resetModules();
        fetchMock.resetMocks();
    });

    it('should refresh access token', async () => {
        const token: ExtendedJWT = {
            accessToken: 'old_access_token',
            accessTokenExpires: Date.now() - 1000, // make sure the token is expired
            refreshToken: 'old_refresh_token',
        };

        const result = await refreshAccessToken(token);
        console.log(result.refreshToken);

        expect(result.accessToken).not.toBe(token.accessToken);
        expect(result.accessTokenExpires).toBeGreaterThan(Date.now());
    });

    it('should handle refresh access token failure', async () => {
        const token: ExtendedJWT = {
            accessToken: 'old_access_token',
            accessTokenExpires: Date.now() - 1000, // make sure the token is expired
            refreshToken: 'old_refresh_token',
        };

        fetchMock.mockResponseOnce(JSON.stringify({ error: 'Invalid grant' }), { status: 400 });

        const result = await refreshAccessToken(token);

        expect(result.error).toEqual('RefreshAccessTokenError');
    });
});
