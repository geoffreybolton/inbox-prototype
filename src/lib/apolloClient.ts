import { ApolloClient, InMemoryCache, HttpLink, split } from '@apollo/client';
import { WebSocketLink } from '@apollo/link-ws';
import { getMainDefinition, offsetLimitPagination } from '@apollo/client/utilities';

const httpLink = new HttpLink({
    uri: process.env.NEXT_PUBLIC_DGRAPH_GRAPHQL_ENDPOINT!,
    headers: {
        'Content-Type': 'application/json',
        'Dg-Auth': `${process.env.DGRAPH_GRAPHQL_KEY!}`,
        'X-Hubspark-Auth': `${process.env.SECRET!}`,
    },
});

const wsLink = new WebSocketLink({
    uri: process.env.NEXT_PUBLIC_DGRAPH_GRAPHQL_WS_ENDPOINT!,
    options: {
        reconnect: true,
        connectionParams: {
            headers: {
                'Dg-Auth': `${process.env.DGRAPH_GRAPHQL_KEY!}`,
            },
        },
    },
});

const splitLink = split(
    ({ query }) => {
        const definition = getMainDefinition(query);
        return definition.kind === 'OperationDefinition' && definition.operation === 'subscription';
    },
    wsLink,
    httpLink,
);

export const client = new ApolloClient({
    link: splitLink,
    cache: new InMemoryCache({
        typePolicies: {
            Query: {
                fields: {
                    queryConversation: offsetLimitPagination(),
                },
            },
        },
    }),
});
