import { gql } from "@apollo/client";

export const GET_CONVERSATION = gql`
  query GetConversation($id: ID!) {
    getConversation(id: $id) {
      __typename
      id
      participants {
        __typename
        id
        name
      }
      webchatParticipants {
        __typename
        id
        name
      }
      messages(order: { asc: timestamp }) {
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
      webchatMessages(order: { asc: timestamp }) {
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
      type
      groupName
      groupType
      ongoing
      startedAt
      lastUpdated
      lastMessage
      team {
        __typename
        id
        title
      }
      businessLocation {
        __typename
        id
        name
      }
      tag {
        __typename
        id
        name
      }
      assigned
      assignedTo {
        __typename
        id
        name
      }
      userConversations {
        id
        hasSeenLatest
        user {
          id
        }
      }
    }
  }
`;

export const GET_CONVERSATIONS = gql`
  query GetConversations($offset: Int!, $limit: Int!) {
    queryConversation(offset: $offset, first: $limit, order: { desc: startedAt }) {
      __typename
      id
      participants {
        __typename
        id
        name
      }
      webchatParticipants {
        __typename
        id
        name
      }
      type
      groupName
      groupType
      ongoing
      startedAt
      lastUpdated
      lastMessage
      team {
        __typename
        id
        title
      }
      businessLocation {
        __typename
        id
        name
      }
      tag {
        __typename
        id
        name
      }
      assigned
      assignedTo {
        __typename
        id
        name
      }
      userConversations {
        id
        hasSeenLatest
        user {
          id
        }
      }
    }
  }
`;
