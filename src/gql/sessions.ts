import { gql } from "@apollo/client";

export const GET_SESSION_TOKEN_BY_REFRESH_TOKEN = gql`
  query GetSessionTokenByRefreshToken($refreshToken: String!) {
    querySession(
      filter: { refreshToken: { eq: $refreshToken } }
      order: { desc: expires }
      first: 1
    ) {
      id
      sessionToken
      expires
    }
  }
`;

export const GET_USER_SESSIONS_BY_EMAIL = gql`
  query GetUserSessionsByEmail($email: String!) {
    queryUser(filter: { email: { eq: $email } }) {
      id
      email
      sessions(order: { desc: expires }, first: 1) {
        id
        sessionToken
        expires
        refreshToken
      }
    }
  }
`;
