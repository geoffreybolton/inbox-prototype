import { gql } from "@apollo/client";

export const HAS_SEEN_LATEST_MESSAGE_FRAGMENT = gql`
  fragment HasSeenLatestMessage on User {
    id
    hasSeenLatestMessage
  }
`;

export const CONV_STUB_FRAGMENT = gql`
  fragment ConvStub on Conversation {
    id
    participants { id name }
    webchatParticipants { id name }
    type
    groupName
    groupType
    ongoing
    startedAt
    lastUpdated
    lastMessage
    team { id title }
    businessLocation { id name }
    tag { id name  }
    assigned
    assignedTo { id name }
    userConversations {
      id
      hasSeenLatest
      user {
        id
      }
    }
  }
`;
