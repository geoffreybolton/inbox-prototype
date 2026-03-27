const nowISO = () => new Date().toISOString();

async function bulkUpdateConversationsReadStatus({ args, dql }) {
    const { userId, convIds, hasSeen } = args;

    const lookup = `
    {
      varUser as var(func: uid(${userId}))
      varConvs as var(func: uid(${convIds.join(", ")}))

      userConvs(func: type(UserConversation))
        @filter(
          uid_in(UserConversation.user, uid(varUser)) AND
          uid_in(UserConversation.conversation, uid(varConvs))
        ) {
          uid
        }
    }`;
    const qres = await dql.query(lookup);

    const hits = qres.data?.userConvs || [];
    if (!hits.length) {
        console.error("[bulk] ZERO matches.");
        return { updatedCount: 0 };
    }

    const nq = hits
        .map(
            (h) =>
                `<${h.uid}> <UserConversation.hasSeenLatest> "${hasSeen}"^^<xs:boolean> .`
        )
        .join("\n");

    const mu = `
    {
      set {
        ${nq}
      }
    }`;

    await dql.mutate(mu, { commitNow: true });

    return { updatedCount: hits.length };
}

async function sendEmail({ args, graphql }) {
  const input = args.input;

  if (!input.senderId) {
    throw new Error("senderId is required to store email message.");
  }

  const apiKey = "key";
  const domain = "m.hello.com";
  const apiUrl = `https://api.mailgun.net/v3/${domain}/messages`;

  const encodeToBase64 = (str) =>
    typeof Buffer !== 'undefined'
      ? Buffer.from(str).toString('base64')
      : btoa(str);

  const formData = new URLSearchParams();
  formData.append("from", input.from);
  formData.append("to", input.to.join(','));
  if (input.cc?.length) formData.append("cc", input.cc.join(','));
  if (input.bcc?.length) formData.append("bcc", input.bcc.join(','));
  if (input.subject) formData.append("subject", input.subject);
  if (input.htmlContent) formData.append("html", input.htmlContent);
  if (input.content) formData.append("text", input.content);

  const response = await fetch(apiUrl, {
    method: 'POST',
    headers: {
      Authorization: 'Basic ' + encodeToBase64(`api:${apiKey}`),
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: formData,
  });

  const result = await response.json();

  if (!response.ok) {
    console.error("Mailgun error:", result);
    throw new Error(`sendEmail failed: ${response.status} - ${result.message || JSON.stringify(result)}`);
  }

  const timestamp = new Date().toISOString();

  const mutation = `
    mutation AddEmail($input: [AddEmailMessageInput!]!) {
      addEmailMessage(input: $input) {
        emailMessage {
          id
          emailId
        }
      }
    }
  `;

  const variables = {
    input: [
      {
        emailId: result.id,
        subject: input.subject,
        content: input.content,
        htmlContent: input.htmlContent,
        from: input.from,
        to: input.to,
        cc: input.cc || [],
        bcc: input.bcc || [],
        status: "sent",
        direction: "outbound",
        folder: "sent",
        timestamp,
        senderId: input.senderId,
        ...(input.conversationId && { conversation: { id: input.conversationId } }),
        ...(input.threadId && { thread: { id: input.threadId } }),
        ...(input.businessLocationId && { businessLocation: { id: input.businessLocationId } }),
        ...(input.attachmentIds?.length && {
          attachments: input.attachmentIds.map(id => ({ id }))
        })
      }
    ]
  };

  const graphqlResult = await graphql(mutation, variables);

  const emailData = graphqlResult?.data?.addEmailMessage?.emailMessage?.[0];
  if (!emailData) {
    console.error("GraphQL email creation failed:", JSON.stringify(graphqlResult));
    throw new Error("Failed to store email metadata in GraphQL");
  }

  return {
    id: emailData.id,
    emailId: result.id,
    subject: input.subject,
    content: input.content,
    htmlContent: input.htmlContent,
    from: input.from,
    to: input.to,
    cc: input.cc || [],
    bcc: input.bcc || [],
    status: "sent",
    direction: "outbound",
    timestamp,
    folder: "sent",
    senderId: input.senderId
  };
}

async function getPageAccessToken(dql, pageId) {
  const q = `
  query { p(func:eq(Page.id,"${pageId}")) { Page.accessToken } }
  `;
  const page = await dql.query(q).then(r => r.data.p?.[0]);
  if (!page?.Page_accessToken)
    throw new Error(`No token stored for page ${pageId}`);
  return page.Page_accessToken;
}

async function sendFacebookMessage({ args, dql }) {
    const {
        recipientId,
        content,
        userToken,
        conversationId,
        facebookPageId,
        businessLocationId,
        requestId,
    } = args.input;

    if (!requestId)  throw new Error("Missing requestId");
    let token = userToken || await getPageAccessToken(dql, facebookPageId);

    const convKey = conversationId ?? `${facebookPageId}-${recipientId}`;
    const ts = nowISO();

  const create = `
  upsert {
    query {
      conv as c(func:eq(Conversation.id,"${convKey}"))
      dupMsg as m(func:eq(FacebookMessage.requestId,"${requestId}"))
    }
    mutation @if(eq(len(dupMsg),0)) {
      set {
        uid(conv) <dgraph.type> "Conversation" .
        uid(conv) <Conversation.id> "${convKey}" .
        uid(conv) <Conversation.pageId> "${facebookPageId}" .
        uid(conv) <Conversation.type> "direct" .
        uid(conv) <Conversation.startedAt> "${ts}" .
        uid(conv) <Conversation.lastUpdated> "${ts}" .

        _:msg <dgraph.type> "FacebookMessage" .
        _:msg <FacebookMessage.requestId> "${requestId}" .
        _:msg <FacebookMessage.content> "${content}" .
        _:msg <FacebookMessage.status> "pending" .
        _:msg <FacebookMessage.direction> "outbound" .
        _:msg <FacebookMessage.timestamp> "${ts}" .
        uid(conv) <Conversation.facebookMessages> _:msg .

        ${businessLocationId ? `
          _:msg <FacebookMessage.businessLocation> _:loc .
          _:loc <BusinessLocation.id> "${businessLocationId}" .
        ` : ""}
      }
    }
  }`;

  const resp = await dql.mutate(create);
  const msgUid = resp.data.uids.msg;
  const convUid = await dql.query(`
    query { c(func:eq(Conversation.id,"${convKey}")) { uid } }
  `).then(r => r.data.c?.[0]?.uid);

  if (!msgUid || !convUid) throw new Error("Upsert failed");

  let fbMessageId, finalStatus = "sent";
  try {
    const r = await fetch(
      `https://graph.facebook.com/v18.0/me/messages?access_token=${token}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recipient: { id: recipientId },
          message: { text: content },
        }),
      }
    );
    const j = await r.json();
    if (!r.ok) {
      finalStatus = "error";
      throw new Error(JSON.stringify(j));
    }
    fbMessageId = j.message_id;
  } catch (err) {
    console.error("FB send failed:", err);
    finalStatus = "error";
    fbMessageId = `temp-${Date.now()}`;
  }

  await dql.mutate(`
    upsert {
      query { dup as x(func:eq(FacebookMessage.fbMessageId,"${fbMessageId}")) }
      mutation @if(eq(len(dup),0)) {
        set {
          <${msgUid}> <FacebookMessage.status> "${finalStatus}" .
          <${msgUid}> <FacebookMessage.fbMessageId> "${fbMessageId}" .
        }
      }
    }`);

  const n = await dql.query(`
    query { node(func:uid(${msgUid})) {
      uid
      FacebookMessage.requestId
      FacebookMessage.fbMessageId
      FacebookMessage.content
      FacebookMessage.status
      FacebookMessage.direction
      FacebookMessage.timestamp
    }}`).then(r => r.data.node?.[0]);

    if (!n) throw new Error("Read-back failed");

  return {
    id: n.uid,
    requestId: n["FacebookMessage.requestId"],
    fbMessageId: n["FacebookMessage.fbMessageId"],
    content: n["FacebookMessage.content"],
    status: n["FacebookMessage.status"],
    direction: n["FacebookMessage.direction"],
    timestamp: n["FacebookMessage.timestamp"],
    conversationId: convUid,
  };
}

self.addGraphQLResolvers({
    "Mutation.bulkUpdateConversationsReadStatus": bulkUpdateConversationsReadStatus,
    "Mutation.sendEmail": sendEmail,
    "Mutation.sendFacebookMessage": sendFacebookMessage,
});
