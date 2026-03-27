import { gql } from "@apollo/client";

export const GET_USER_CONTACTS = gql`
  query GetUserContacts($userId: ID!) {
    getUser(id: $userId) {
      __typename
      id
      name
      contacts {
        __typename
        id
        user {
          __typename
          id
          name
        }
        webchatUser {
          __typename
          id
          name
        }
        crmContact {
          __typename
          id
          firstName
          lastName
        }
        displayName
        avatarUrl
        createdAt
        updatedAt
        userContacts {
          __typename
          id
          name
        }
      }
    }
  }
`;
