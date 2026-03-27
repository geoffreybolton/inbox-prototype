import { gql } from "@apollo/client";

export const GET_INITIAL_CONVERSATION_MESSAGES = gql`
  query GetInitialConversationMessages($conversationId: ID!) {
    getConversation(id: $conversationId) {
      __typename
      id
      messages(order: { desc: timestamp }, first: 20) {
        __typename
        id
        content
        timestamp
        sender {
          __typename
          id
          name
        }
        recipient {
          __typename
          id
          name
        }
        webchatUserRecipient {
          __typename
          id
          name
        }
        businessLocation {
          __typename
          id
          name
        }
      }
      webchatMessages(order: { desc: timestamp }, first: 20) {
        __typename
        id
        content
        timestamp
        sender {
          __typename
          id
          name
        }
        recipient {
          __typename
          id
          name
        }
        businessLocation {
          __typename
          id
          name
        }
      }
    }
  }
`;

export const GET_OLDER_CONVERSATION_MESSAGES = gql`
  query GetOlderConversationMessages($conversationId: ID!, $beforeDate: DateTime!) {
    getConversation(id: $conversationId) {
      __typename
      id
      messages(
        filter: { timestamp: { le: $beforeDate } }
        order: { desc: timestamp }
        first: 20
      ) {
        __typename
        id
        content
        timestamp
        sender {
          __typename
          id
          name
        }
        recipient {
          __typename
          id
          name
        }
        webchatUserRecipient {
          __typename
          id
          name
        }
        businessLocation {
          __typename
          id
          name
        }
      }
      webchatMessages(
        filter: { timestamp: { le: $beforeDate } }
        order: { desc: timestamp }
        first: 20
      ) {
        __typename
        id
        content
        timestamp
        sender {
          __typename
          id
          name
        }
        recipient {
          __typename
          id
          name
        }
        businessLocation {
          __typename
          id
          name
        }
      }
    }
  }
`;
