import { NextRequest, NextResponse } from 'next/server';
import { Readable } from 'stream';
import crypto from 'crypto';
import { formatISO } from 'date-fns';
import multiparty from 'multiparty';
import type { IncomingMessage } from 'http';

// if using S3
/*
import AWS from 'aws-sdk';
const s3 = new AWS.S3();
*/

/*async function findConversationIdByInReplyTo(inReplyTo: string): Promise<string | null> {
    const lookupQuery = `
      query FindConversationByEmailId($eid: String!) {
        queryEmailMessage(filter: { emailId: { eq: $eid } }) {
          id
          emailId
          conversation {
            id
          }
        }
      }
    `;

    const variables = { eid: inReplyTo };

    const resp = await fetch(process.env.DGRAPH_ENDPOINT!, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "Dg-Auth": process.env.DGRAPH_GRAPHQL_KEY!,
            "X-Hubspark-Auth": process.env.SECRET!,
        },
        body: JSON.stringify({ query: lookupQuery, variables }),
    });

    const json = await resp.json();
    if (!resp.ok || json.errors) {
        console.error("Error looking up conversation by emailId:", json.errors);
        return null;
    }

    const match = json.data.queryEmailMessage?.[0];
    if (!match?.message?.conversation?.id) {
        return null;
    }
    return match.message.conversation.id;
}*/

/*function parseMessageHeaders(jsonString: string): Record<string, string> {
    try {
        const arr = JSON.parse(jsonString);
        const result: Record<string, string> = {};
        for (const [key, value] of arr) {
            result[key.toLowerCase()] = value;
        }
        return result;
    } catch (err) {
        console.error("Failed to parse message-headers JSON:", err);
        return {};
    }
}

function stripAngleBrackets(s?: string) {
    if (!s) return "";
    return s.replace(/[<>]/g, "").trim();
}

async function findConversationIdByEmailId(eid: string): Promise<string | null> {
    const lookupQuery = `
      query FindConversationByEmailId($eid: String!) {
        queryEmailMessage(filter: { emailId: { eq: $eid } }) {
          id
          emailId
          conversation {
            id
          }
        }
      }
    `;

    const variables = { eid };

    const resp = await fetch(process.env.DGRAPH_ENDPOINT!, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "Dg-Auth": process.env.DGRAPH_GRAPHQL_KEY!,
            "X-Hubspark-Auth": process.env.SECRET!,
        },
        body: JSON.stringify({ query: lookupQuery, variables }),
    });

    const json = await resp.json();
    if (!resp.ok || json.errors) {
        console.error("Error looking up conversation by emailId:", json.errors);
        return null;
    }

    const match = json.data.queryEmailMessage?.[0];
    return match?.message?.conversation?.id || null;
}*/

export async function POST(req: NextRequest) {
    try {
        const { fields, files } = await parseMultipart(req);

        /*const { timestamp, token, signature } = fields;
        if (!timestamp || !token || !signature) {
            return NextResponse.json(
                { error: 'Missing Mailgun signature fields' },
                { status: 400 }
            );
        }
        if (!verifyMailgunSignature(timestamp, token, signature)) {
            return NextResponse.json({ error: 'Invalid Mailgun signature' }, { status: 403 });
        }*/

        const from = fields.from;
        const subject = fields.subject || "(No Subject)";
        const bodyPlain = fields['body-plain'] || "";
        const bodyHtml = fields['body-html'] || "";
        //const inReplyToRaw = fields["In-Reply-To"] || "";
        //const inReplyTo = inReplyToRaw.replace(/[<>]/g, "");
        //const headersObj = parseMessageHeaders(fields["message-headers"] || "[]");
        //const rawMessageId = stripAngleBrackets(headersObj["message-id"] || "");
        //const rawInReplyTo = stripAngleBrackets(headersObj["in-reply-to"] || "");

        /*let conversationId: string | null = null;
        if (rawInReplyTo) {
            conversationId = await findConversationIdByEmailId(rawInReplyTo);
        }*/

        /*let conversationId: string | null = null;
        if (inReplyTo) {
            conversationId = await findConversationIdByInReplyTo(inReplyTo);
        }*/

        const attachments = buildAttachmentArray(files);

        /*
        const attachments = await buildS3Attachments(files);
        */

        const inboundResult = await storeInboundEmail({
            //emailId: rawMessageId,
            from,
            to: fields.recipient,
            subject,
            bodyPlain,
            bodyHtml,
            attachments,
            mailgunTimestamp: fields.timestamp,
            //conversationId: conversationId ?? undefined,
        });

        return NextResponse.json({
            success: true,
            data: inboundResult,
        });
    } catch (err) {
        console.error("Error handling inbound email:", err);
        return NextResponse.json({ error: String(err) }, { status: 500 });
    }
}

async function parseMultipart(req: NextRequest): Promise<{
    fields: Record<string, any>;
    files: Record<string, any>;
}> {
    const contentType = req.headers.get('content-type') || '';
    if (!contentType.includes('multipart/form-data')) {
        throw new Error('Not a multipart/form-data request');
    }

    const arrayBuffer = await req.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const stream = new Readable({
        read() {
            this.push(buffer);
            this.push(null);
        },
    }) as (Readable & { headers: Record<string, string> });

    stream.headers = {
        'content-type': contentType,
    };

    const nodeReq = Object.assign(stream, {
        headers: {
            'content-type': contentType
        },
        method: 'POST',
        url: req.url
    }) as unknown as IncomingMessage;

    return new Promise<{ fields: Record<string, string>; files: Record<string, any> }>((resolve, reject) => {
        const form = new multiparty.Form();
        form.parse(nodeReq, (err, fields, files) => {
            if (err) return reject(err);

            const flattenedFields: Record<string, string> = {};
            for (const key of Object.keys(fields)) {
                flattenedFields[key] = fields[key][0];
            }
            resolve({ fields: flattenedFields, files });
        });
    });
}

/*function verifyMailgunSignature(timestamp: string, token: string, signature: string): boolean {
    const mailgunSigningKey = process.env.MAILGUN_SIGNING_KEY || "";
    const data = timestamp + token;
    const hmac = crypto.createHmac("sha256", mailgunSigningKey).update(data).digest("hex");
    return hmac === signature;
}*/

function buildAttachmentArray(files: Record<string, any>): {
    filename: string;
    contentType: string;
    data: string; // base64
}[] {
    const results: any[] = [];

    for (const key in files) {
        if (key.startsWith('attachment')) {
            for (const file of files[key]) {
                const { originalFilename, headers, path } = file;
                const fileBuffer = require('fs').readFileSync(path);
                const base64Data = fileBuffer.toString('base64');

                results.push({
                    filename: originalFilename,
                    contentType: headers['content-type'],
                    data: base64Data,
                });
            }
        }
    }

    return results;
}

/*
import AWS from 'aws-sdk';
const s3 = new AWS.S3();

async function buildS3Attachments(files: Record<string, any>) {
  const attachments = [];

  for (const key in files) {
    if (key.startsWith('attachment')) {
      for (const file of files[key]) {
        const { originalFilename, headers, path } = file;
        const fileBuffer = require('fs').readFileSync(path);

        const s3Key = `inbound-attachments/${Date.now()}-${originalFilename}`;
        await s3
          .putObject({
            Bucket: process.env.S3_BUCKET_NAME!,
            Key: s3Key,
            Body: fileBuffer,
            ContentType: headers['content-type'],
          })
          .promise();

        attachments.push({
          filename: originalFilename,
          contentType: headers['content-type'],
          s3Key: s3Key,  // or url, if you generate a presigned link
        });
      }
    }
  }

  return attachments;
}
*/

async function storeInboundEmail(args: {
    //emailId?: string;
    from?: string;
    to?: string;
    subject?: string;
    bodyPlain?: string;
    bodyHtml?: string;
    attachments?: {
        filename: string;
        contentType: string;
        // data if base64, or s3Key/url if S3
        data?: string;
        s3Key?: string;
        s3Url?: string;
    }[];
    mailgunTimestamp?: string;
    //conversationId?: string;
}) {
    // Convert Mailgun's timestamp to ISO
    const isoTimestamp = formatISO(
        args.mailgunTimestamp ? new Date(parseInt(args.mailgunTimestamp) * 1000) : new Date()
    );

    /*let conversationInput: any;
    if (args.conversationId) {
        conversationInput = { id: args.conversationId };
    } else {
        conversationInput = {
            startedAt: new Date().toISOString(),
        };
    }*/

    // 'to' as array if multiple
    const toArray = args.to ? [args.to] : [];

    const attachmentInputs = (args.attachments || []).map((att) => ({
        filename: att.filename,
        contentType: att.contentType,
        data: att.data,   // only if storing base64 in Dgraph
        s3Key: att.s3Key, // if using S3
    }));

    const mutation = `
      mutation AddInbound($input: [AddEmailMessageInput!]!) {
        addEmailMessage(input: $input) {
          emailMessage {
            id
            subject
            content
            htmlContent
            #emailId
            from
            to
            #cc
            #bcc
            status
            direction
            timestamp
            #conversation {
              #id
              #startedAt
            #}
            attachments {
              id
              filename
              contentType
              data
              s3Key
            }
          }
        }
      }
    `;

    const variables = {
        input: [
            {
                // emailId: args.emailId || "",
                from: args.from || "",
                to: toArray,
                //cc: cc ? [cc] : [],
                //bcc: bcc ? [bcc] : [],
                subject: args.subject || "(No Subject)",
                content: args.bodyPlain || "",
                htmlContent: args.bodyHtml || "",
                direction: "inbound",
                timestamp: isoTimestamp,
                // conversation: conversationInput,
                attachments: attachmentInputs,
            },
        ],
    };

    const resp = await fetch(process.env.DGRAPH_GRAPHQL_ENDPOINT!, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Dg-Auth': `${process.env.DGRAPH_GRAPHQL_KEY!}`,
            'X-Hubspark-Auth': `${process.env.SECRET!}`,
        },
        body: JSON.stringify({ query: mutation, variables }),
    });

    const json = await resp.json();
    if (!resp.ok || json.errors) {
        throw new Error(`Dgraph insert inbound error: ${JSON.stringify(json.errors)}`);
    }

    return json.data.addEmailMessage.emailMessage[0];
}
