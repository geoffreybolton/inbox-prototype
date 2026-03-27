import { gql } from "@apollo/client";

export const GET_ALL_LOCATIONS = gql`
  query GetAllLocations {
    queryBusinessLocation {
      __typename
      id
      name
    }
  }
`;
