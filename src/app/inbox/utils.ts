import type React from "react";
import { ApolloCache, Reference, StoreObject, gql } from "@apollo/client";
import { GET_CONVERSATIONS, CONV_STUB_FRAGMENT } from "./gql";
import {
    Message,
    WebchatMsg,
    MessageType,
    Conversation,
    DayChunk
} from "./types";

export function mapMessages(rawMessages: any[]): Message[] {
    return rawMessages.map((m: any) => ({
        __typename: "Message",
        id: m.id,
        content: m.content,
        sender: {
            __typename: "User",
            id: m.sender?.id,
            name: m.sender?.name,
        },
        recipient: m.recipient
            ? {
                __typename: "User",
                id: m.recipient.id,
                name: m.recipient.name,
            }
            : null,
        webchatUserRecipient: m.webchatUserRecipient
            ? {
                __typename: "WebchatUser",
                id: m.webchatUserRecipient.id,
                name: m.webchatUserRecipient.name,
            }
            : null,
        timestamp: m.timestamp,
        businessLocation: m.businessLocation
            ? {
                __typename: "BusinessLocation",
                id: m.businessLocation.id,
                name: m.businessLocation.name,
            }
            : null,
    }));
}

export function mapWebchatMessages(rawMessages: any[]): WebchatMsg[] {
    return rawMessages.map((wm: any) => ({
        __typename: "WebchatMessage",
        id: wm.id,
        content: wm.content,
        sender: {
            __typename: "WebchatUser",
            id: wm.sender?.id,
            name: wm.sender?.name,
        },
        recipient: wm.recipient
            ? {
                __typename: "User",
                id: wm.recipient.id,
                name: wm.recipient.name,
            }
            : null,
        timestamp: wm.timestamp,
        businessLocation: wm.businessLocation
            ? {
                __typename: "BusinessLocation",
                id: wm.businessLocation.id,
                name: wm.businessLocation.name,
            }
            : null,
    }));
}

export function transformConversationMessages(
    msgs: any[],
    webchatMsgs: any[]
): MessageType[] {
    const arr = mapMessages(msgs);
    const webchatArr = mapWebchatMessages(webchatMsgs);

    return [...arr, ...webchatArr].sort(
        (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
    );
}

export function chunkMessagesByDay(messages: MessageType[]): DayChunk[] {
    const map: Record<string, MessageType[]> = {};
    for (const msg of messages) {
        const dayStr = new Date(msg.timestamp).toISOString().slice(0, 10);
        if (!map[dayStr]) {
            map[dayStr] = [];
        }
        map[dayStr].push(msg);
    }
    return Object.keys(map)
        .sort()
        .map((dayKey) => ({
            day: dayKey,
            messages: map[dayKey],
        }));
}

export function updateLocalCacheWithConversation(
    cache: ApolloCache<any>,
    newConv: Conversation,
    limit = 10
) {
    try {
        const existing = cache.readQuery<{
            queryConversation: Conversation[];
        }>({
            query: GET_CONVERSATIONS,
            variables: { offset: 0, limit },
        });

        if (!existing?.queryConversation) return;

        const found = existing.queryConversation.some((c) => c.id === newConv.id);
        if (!found) {
            const updatedList = [...existing.queryConversation, newConv];
            cache.writeQuery<{
                queryConversation: Conversation[];
            }>({
                query: GET_CONVERSATIONS,
                variables: { offset: 0, limit },
                data: {
                    queryConversation: updatedList,
                },
            });
        }
    } catch (err) {
        console.error("Error updating local cache with new conversation:", err);
    }
}

export function pushConversationToTop(
    updater: React.Dispatch<React.SetStateAction<Conversation[]>>,
    convId: string,
    lastMessage: string,
    lastUpdatedISO: string,
    convoListRef: React.MutableRefObject<any>
) {
    updater(prev => {
        const target = prev.find(c => c.id === convId);
        if (!target) return prev;

        const updatedTarget: Conversation = {
            ...target,
            lastMessage,
            lastUpdated: lastUpdatedISO,
            startedAt: target.startedAt ?? lastUpdatedISO
        };

        return [updatedTarget, ...prev.filter(c => c.id !== convId)];
    });

    const listRef = convoListRef.current;

    if (!listRef) return;

    if (typeof listRef.resetAfterIndex === "function") {
        listRef.resetAfterIndex(0, true);
    } else if (typeof listRef.scrollToItem === "function") {
        listRef.scrollToItem(0, "start");
    }
}

export function addGroupConversationStub(
    cache: ApolloCache<object>,
    stub: Conversation
): Reference {
    const ref = cache.writeFragment<Conversation>({
        data: stub,
        fragment: gql`
          fragment GroupConversationStub on Conversation {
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
            tag { id name }
          }
        `,
    }) as Reference;

    if (!ref) {
        throw new Error("writeFragment could not generate a Reference");
    }

    type Ref = Reference | StoreObject;

    cache.modify({
        fields: {
            queryConversation(
                existing: Ref | readonly Ref[] | undefined = [],
                { readField }
            ): readonly Ref[] {
                const list: Ref[] = Array.isArray(existing)
                    ? [...existing]
                    : existing
                        ? [existing]
                        : [];
                if (list.some((r) => readField("id", r) === stub.id)) {
                    return list as readonly Ref[];
                }
                list.splice(0, 0, ref);
                return list as readonly Ref[];
            },
        },
    });

    return ref;
}

export function prependConversationRef(
    cache: ApolloCache<unknown>,
    ref: Reference,
) {
    type Ref = Reference | StoreObject;

    cache.modify({
        fields: {
            queryConversation(
                existing: Ref | readonly Ref[] | Record<string, Ref> | undefined = [],
                { readField },
            ): Ref | readonly Ref[] | Record<string, Ref> {
                let list: Ref[] = [];
                if (Array.isArray(existing)) {
                    list = [...existing];
                }
                else if (
                    existing &&
                    typeof existing === "object" &&
                    Object.keys(existing).every(k => /^\d+$/.test(k))
                ) {
                    list = Object.keys(existing)
                        .sort((a, b) => Number(a) - Number(b))
                        .map((k) => (existing as Record<string, Ref>)[k]);
                }
                else if (existing) {
                    list = [existing as Ref];
                }
                const newId = readField<string>("id", ref);
                if (list.some((r) => readField("id", r) === newId)) {
                    return existing;
                }
                list.unshift(ref);
                if (Array.isArray(existing)) {
                    return list as readonly Ref[];
                }
                if (
                    existing &&
                    typeof existing === "object" &&
                    Object.keys(existing).every(k => /^\d+$/.test(k))
                ) {
                    const obj: Record<string, Ref> = {};
                    list.forEach((r, i) => { obj[i] = r; });
                    return obj;
                }

                return list as readonly Ref[];
            },
        },
    });
}

export function addConversationStub(
    cache: ApolloCache<unknown>,
    stub: Conversation
): Reference {
    const ref = cache.writeFragment<Conversation>({
        fragment: CONV_STUB_FRAGMENT,
        data: stub,
    }) as Reference;

    prependConversationRef(cache, ref);
    return ref;
}
