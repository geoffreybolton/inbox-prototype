import { gql } from "@apollo/client";

export const UPDATE_HAS_SEEN_LATEST = gql`
  mutation UpdateUserHasSeenLatest($id: ID!, $value: Boolean!) {
    updateUser(
      input: {
        filter: { id: [$id] }
        set: { hasSeenLatestMessage: $value }
      }
    ) {
      user {
        id
        hasSeenLatestMessage
      }
    }
  }
`;

export const BULK_UPDATE_CONVERSATIONS_READ_STATUS = gql`
  mutation BulkUpdateConversationsReadStatus($userId: ID!, $convIds: [ID!]!, $hasSeen: Boolean!) {
    bulkUpdateConversationsReadStatus(
      userId: $userId
      convIds: $convIds
      hasSeen: $hasSeen
    ) {
      updatedCount
    }
  }
`;
