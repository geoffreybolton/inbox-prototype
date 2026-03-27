import dgraph from "dgraph-js-http";

const clientStub = new dgraph.DgraphClientStub(
    process.env.NEXT_PUBLIC_DGRAPH_ENDPOINT!,
);

const dgraphClient = new dgraph.DgraphClient(clientStub);

dgraphClient.setSlashApiKey(process.env.NEXT_PUBLIC_DGRAPH_GRAPH_API_KEY!);

export default dgraphClient;
