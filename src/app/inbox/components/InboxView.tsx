import React, { FC, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ApolloCache, gql, useApolloClient, useLazyQuery, useMutation, useQuery } from "@apollo/client";
import ChatSDK from "chat-sdk-ts/dist/chat-sdk.esm.js";
import { FixedSizeList as FixedSizeList, VariableSizeList as List } from "react-window";
import throttle from "lodash/throttle";
import { useSession } from "next-auth/react";
import { GET_SESSION_TOKEN_BY_REFRESH_TOKEN, GET_USER_SESSIONS_BY_EMAIL, GET_ALL_LOCATIONS } from "@/gql";
import { cn } from "@/lib/utils";
import {
    GET_CONVERSATION,
    GET_CONVERSATIONS,
    GET_INITIAL_CONVERSATION_MESSAGES,
    GET_OLDER_CONVERSATION_MESSAGES,
    GET_USER_CONTACTS,
    HAS_SEEN_LATEST_MESSAGE_FRAGMENT,
    CONV_STUB_FRAGMENT,
    UPDATE_HAS_SEEN_LATEST,
    BULK_UPDATE_CONVERSATIONS_READ_STATUS
} from "@/app/inbox/gql";
import type {
    UpdateUserHasSeenLatestData,
    Sender,
    WebchatSender,
    Contact,
    BusinessLocation,
    Tag,
    Message,
    WebchatMsg,
    MessageType,
    Conversation,
    DayChunk
} from "@/app/inbox/types";
import {
    mapMessages,
    mapWebchatMessages,
    transformConversationMessages,
    chunkMessagesByDay,
    updateLocalCacheWithConversation,
    pushConversationToTop,
    addGroupConversationStub,
    addConversationStub
} from "@/app/inbox/utils";

const InboxView: React.FC = () => {
    const {data: session} = useSession();
    const userId = session?.user?.id;
    const userId2 = "0xfffd8d728781cb52";
    const provider = session?.provider;
    const [sessionToken, setSessionToken] = useState<string | null>(null);
    const [activeRecipientId, setActiveRecipientId] = useState<string | null>(null);
    const chatSDKRef = useRef<ChatSDK | null>(null);
    const prevTokenRef = useRef<string | null>(null);
    const handleServerEventRef = useRef<(data: any) => void>(() => {});
    const [dayChunks, setDayChunks] = useState<DayChunk[]>([]);
    const [flatMessages, setFlatMessages] = useState<MessageType[]>([]);
    const [chatInput, setChatInput] = useState("");
    const [fetchingOlder, setFetchingOlder] = useState(false);
    const [fetchError, setFetchError] = useState<string | null>(null);
    const [conversations, setConversations] = useState<Conversation[]>([]);
    const [hasMoreConvos, setHasMoreConvos] = useState(true);
    const [activeConversationId, setActiveConversationId] = useState<string | null>(
        null
    );
    const currentBusinessLocationId = "0xfffd8d729a665136";
    const [selectedConversations, setSelectedConversations] = useState<Set<string>>(new Set());
    const [allLocations, setAllLocations] = useState<BusinessLocation[]>([]);
    const [selectedLocationId, setSelectedLocationId] = useState<string | null>(null);
    const [shareOldMessages, setShareOldMessages] = useState<boolean>(false);
    const [conversationFilter, setConversationFilter] = useState<"All" | "Unassigned" | "Mine" | "Other">("All");
    const [ongoingFilter, setOngoingFilter] = useState<"Open" | "Closed">("Open");
    const [bulkActions, setBulkActions] = useState(false);
    const convoListRef = useRef<any>(null);
    const listRef = useRef<any>(null);
    const oldScrollOffsetRef = useRef<number>(0);
    const sizeMapRef = useRef<Record<string, number>>({});
    const observerRefMap = useRef<Record<string, ResizeObserver>>({});
    const [autoScroll, setAutoScroll] = useState(true);
    const client = useApolloClient();

    const [conversationStates, setConversationStates] = useState<{
        [convId: string]: {
            oldestLoadedDate: Date | null;
            allMessagesLoaded: boolean;
        };
    }>({});

    const getConvState = useCallback(
        (convId: string): { oldestLoadedDate: Date | null; allMessagesLoaded: boolean } => {
            return conversationStates[convId] || { oldestLoadedDate: null, allMessagesLoaded: false };
        },
        [conversationStates]
    );

    const updateConvState = useCallback(
        (convId: string, partial: Partial<{ oldestLoadedDate: Date | null; allMessagesLoaded: boolean }>) => {
            setConversationStates((prev) => {
                const current = prev[convId] || { oldestLoadedDate: null, allMessagesLoaded: false };
                return {
                    ...prev,
                    [convId]: {
                        ...current,
                        ...partial
                    }
                };
            });
        },
        []
    );

    const conversationCache = useRef<Record<string, MessageType[]>>({});

    useEffect(() => {
        if (!session) {
            setSessionToken(null);
            return;
        }
        const nowISO = new Date().toISOString();
        if (provider === "credentials" && session.refreshToken) {
            const refreshToken = session.refreshToken;
            client.query({
                query: GET_SESSION_TOKEN_BY_REFRESH_TOKEN,
                variables: {refreshToken},
            }).then((resp) => {
                const sessions = resp.data?.querySession ?? [];
                const newest = sessions[0];
                if (!newest) {
                    setSessionToken(null);
                    return;
                }
                const valid = newest.expires > nowISO ? newest.sessionToken : null;
                setSessionToken(valid);
            }).catch((err) => {
                console.error("Error fetching session token:", err);
            });
        } else {
            const userEmail = session.user?.email;
            if (!userEmail) {
                console.warn("No email found in session for a social provider.");
                setSessionToken(null);
                return;
            }
            client.query({
                query: GET_USER_SESSIONS_BY_EMAIL,
                variables: { email: userEmail },
            }).then((resp) => {
                const userData = resp.data?.queryUser?.[0];
                if (!userData) {
                    console.warn("No user found by this email:", userEmail);
                    setSessionToken(null);
                    return;
                }
                const sessions = userData.sessions ?? [];
                const newest = sessions[0];
                if (!newest) {
                    setSessionToken(null);
                    return;
                }
                const valid = newest.expires > nowISO ? newest.sessionToken : null;
                setSessionToken(valid);
            }).catch((err) => {
                console.error("Error fetching session token by email:", err);
            });
        }
    }, [session, provider, client]);

    useEffect(() => {
    }, [sessionToken]);

    useEffect(() => {
        prevTokenRef.current = sessionToken;
    }, [sessionToken]);

    useEffect(() => {
        client
            .query({
                query: GET_ALL_LOCATIONS,
                fetchPolicy: "network-only",
            })
            .then((resp) => {
                setAllLocations(resp.data?.queryBusinessLocation || []);
            })
            .catch((err) => {
                console.error("Failed to load business locations:", err);
            });
    }, [client]);

    const {
        data: contactsData,
    } = useQuery(GET_USER_CONTACTS, {
        variables: { userId },
    });

    const contacts: Contact[] = contactsData?.getUser?.contacts ?? [];

    const webchatContacts: WebchatSender[] = contacts
        .map((contact) => contact.webchatUser)
        .filter((wUser): wUser is WebchatSender => Boolean(wUser));

    const [updateHasSeenLatestMutation] = useMutation(UPDATE_HAS_SEEN_LATEST, {
        onError: (error) => {
            console.error("Error updating hasSeenLatestMessage:", error);
        },
    });

    const readHasSeenLatestFromCache = useCallback(
        (userId: string) => {
            const userCacheData = client.readFragment<{
                __typename: "User";
                id: string;
                hasSeenLatestMessage?: boolean;
            }>({
                id: client.cache.identify({ __typename: "User", id: userId }),
                fragment: HAS_SEEN_LATEST_MESSAGE_FRAGMENT,
            });
            return userCacheData?.hasSeenLatestMessage ?? false;
        },
        [client]
    );

    const markUserHasSeenLatestMessage = useCallback(
        async (userId: string, hasSeen: boolean) => {
            const existingValue = readHasSeenLatestFromCache(userId);
            if (existingValue === hasSeen) {
                return;
            }
            client.writeFragment<UpdateUserHasSeenLatestData>({
                id: client.cache.identify({ __typename: "User", id: userId }),
                fragment: HAS_SEEN_LATEST_MESSAGE_FRAGMENT,
                data: {
                    __typename: "User",
                    id: userId,
                    hasSeenLatestMessage: hasSeen,
                },
            });

            try {
                await updateHasSeenLatestMutation({
                    variables: { id: userId, value: hasSeen },
                    optimisticResponse: {
                        updateUser: {
                            __typename: "UpdateUserPayload",
                            user: [
                                {
                                    __typename: "User",
                                    id: userId,
                                    hasSeenLatestMessage: hasSeen,
                                },
                            ],
                        },
                    },
                });
            } catch (err) {
                console.error("updateHasSeenLatestMutation error:", err);
            }
        },
        [client, updateHasSeenLatestMutation, readHasSeenLatestFromCache]
    );

    const { loading: initialLoading, error: initialError } = useQuery(
        GET_INITIAL_CONVERSATION_MESSAGES,
        {
            variables: activeConversationId
                ? { conversationId: activeConversationId }
                : undefined,
            skip: !activeConversationId,
            fetchPolicy: "no-cache",
            onCompleted: (resp) => {
                if (!activeConversationId) return;
                if (!userId) {
                    console.warn("No userId. Skipping mark user has seen latest message.");
                    return;
                }
                const conv = resp?.getConversation;
                if (!conv) return;

                const convSent = mapMessages(conv.messages ?? []);
                const convWebchat = mapWebchatMessages(conv.webchatMessages ?? []);
                const combinedAsc = [...convSent, ...convWebchat].sort(
                    (a: MessageType, b: MessageType) =>
                        new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
                );

                if (combinedAsc.length < 20) {
                    updateConvState(activeConversationId, { allMessagesLoaded: true });
                }
                if (combinedAsc.length) {
                    updateConvState(activeConversationId, {
                        oldestLoadedDate: new Date(combinedAsc[0].timestamp)
                    });
                }

                conversationCache.current[activeConversationId] = combinedAsc;

                if (activeConversationId) {
                    try {
                        writeConversationMessagesToCache(
                            activeConversationId,
                            combinedAsc,
                            "append"
                        );
                    } catch (err: any) {
                        console.error("Error writing initial messages to cache:", err);
                    }
                }

                (async () => {
                    try {
                        await markUserHasSeenLatestMessage(userId, true);
                        readHasSeenLatestFromCache(userId);
                    } catch (err) {
                        console.error("Error marking user as seen latest message:", err);
                    }
                })();
            },
            onError: (err) => {
                console.error("[Initial] error:", err);
                setFetchError("Failed to load initial conversation messages.");
            },
        }
    );

    const [fetchOlderConversationMessages] = useLazyQuery(
        GET_OLDER_CONVERSATION_MESSAGES,
        {
            onCompleted: (resp) => {
                setFetchingOlder(false);
                if (!activeConversationId) return;
                const conv = resp?.getConversation;
                if (!conv) return;

                const olderSent = mapMessages(conv.messages ?? []);
                const olderReceived = mapWebchatMessages(conv.webchatMessages ?? []);
                const olderAsc = [...olderSent, ...olderReceived].sort(
                    (a: MessageType, b: MessageType) =>
                        new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
                );

                if (olderAsc.length < 20) {
                    updateConvState(activeConversationId, { allMessagesLoaded: true });
                }
                if (olderAsc.length) {
                    updateConvState(activeConversationId, {
                        oldestLoadedDate: new Date(olderAsc[0].timestamp)
                    });
                }

                const prevCache = conversationCache.current[activeConversationId] ?? [];
                const merged = [...olderAsc, ...prevCache];
                const uniqueMap = new Map(merged.map(m => [m.id, m]));
                conversationCache.current[activeConversationId] = Array.from(uniqueMap.values()).sort(
                    (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
                );

                if (activeConversationId) {
                    try {
                        writeConversationMessagesToCache(
                            activeConversationId,
                            olderAsc,
                            "prepend"
                        );
                    } catch (err: any) {
                        console.error("Error writing older messages to cache:", err);
                    }
                }
            },
            onError: (err) => {
                setFetchingOlder(false);
                console.error("[OlderMessages] error:", err);
                setFetchError("Failed to load older conversation messages.");
            }
        }
    );

    const rebuildDayChunksForConversation = useCallback(
        (conversationId: string) => {
            const manualMessages = conversationCache.current[conversationId];
            if (manualMessages && manualMessages.length) {
                const combined = [...manualMessages].sort(
                    (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
                );

                combined.forEach(msg => {
                    msg.isMe = (msg.sender?.id === userId);
                });

                const chunked = chunkMessagesByDay(combined);
                setDayChunks(chunked);
                setFlatMessages(combined);
                return;
            }
            const existing = client.readQuery<{
                getConversation: {
                    id: string;
                    messages?: Message[];
                    webchatMessages?: WebchatMsg[];
                };
            }>({
                query: GET_INITIAL_CONVERSATION_MESSAGES,
                variables: { conversationId },
            });

            if (!existing?.getConversation) {
                setDayChunks([]);
                setFlatMessages([]);
                return;
            }

            const oldMsgs = existing.getConversation.messages ?? [];
            const oldWebchats = existing.getConversation.webchatMessages ?? [];
            const combined: MessageType[] = [...oldMsgs, ...oldWebchats].map((m) => ({
                ...m,
                isMe: m.sender?.id === userId,
            }));

            combined.sort(
                (a, b) =>
                    new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
            );

            const chunked = chunkMessagesByDay(combined);
            setDayChunks(chunked);
            setFlatMessages(combined);
        },
        [client, userId]
    );

    const writeConversationMessagesToCache = useCallback(
        (
            conversationId: string,
            incomingMsgs: MessageType[],
            mode: "append" | "prepend"
        ) => {
            const existing = client.readQuery<{
                getConversation: {
                    __typename: "Conversation";
                    id: string;
                    messages?: Message[];
                    webchatMessages?: WebchatMsg[];
                };
            }>({
                query: GET_INITIAL_CONVERSATION_MESSAGES,
                variables: { conversationId },
            });

            if (!existing?.getConversation) {
                client.writeQuery<{
                    getConversation: {
                        __typename: "Conversation";
                        id: string;
                        messages?: Message[];
                        webchatMessages?: WebchatMsg[];
                    };
                }>({
                    query: GET_INITIAL_CONVERSATION_MESSAGES,
                    variables: { conversationId },
                    data: {
                        getConversation: {
                            __typename: "Conversation",
                            id: conversationId,
                            messages: mode === "append" ? incomingMsgs.filter(
                                (m) => m.__typename === "Message"
                            ) as Message[] : [],
                            webchatMessages: mode === "append" ? incomingMsgs.filter(
                                (m) => m.__typename === "WebchatMessage"
                            ) as WebchatMsg[] : [],
                        },
                    },
                });
                rebuildDayChunksForConversation(conversationId);
                return;
            }

            const oldMsgs = existing.getConversation.messages ?? [];
            const oldWebchats = existing.getConversation.webchatMessages ?? [];

            const newMsgs = incomingMsgs.filter(m => m.__typename === "Message") as Message[];
            const newWMsgs = incomingMsgs.filter(m => m.__typename === "WebchatMessage") as WebchatMsg[];

            let mergedMsgs = mode === "append"
                ? [...oldMsgs, ...newMsgs]
                : [...newMsgs, ...oldMsgs];

            let mergedWMsgs = mode === "append"
                ? [...oldWebchats, ...newWMsgs]
                : [...newWMsgs, ...oldWebchats];

            mergedMsgs = Array.from(new Map(mergedMsgs.map((m) => [m.id, m])).values());
            mergedWMsgs = Array.from(new Map(mergedWMsgs.map((m) => [m.id, m])).values());

            client.writeQuery<{
                getConversation: {
                    __typename: "Conversation";
                    id: string;
                    messages?: Message[];
                    webchatMessages?: WebchatMsg[];
                };
            }>({
                query: GET_INITIAL_CONVERSATION_MESSAGES,
                variables: { conversationId },
                data: {
                    getConversation: {
                        ...existing.getConversation,
                        messages: mergedMsgs,
                        webchatMessages: mergedWMsgs,
                    },
                },
            });

            rebuildDayChunksForConversation(conversationId);
        },
        [client, rebuildDayChunksForConversation]
    );

    const {
        data: convoData,
        loading: loadingConvos,
        error: errorConvos,
        fetchMore,
    } = useQuery(GET_CONVERSATIONS, {
        variables: { offset: 0, limit: 10 },
        notifyOnNetworkStatusChange: true,
        fetchPolicy: "cache-and-network",
        nextFetchPolicy: "cache-first",
        onError: (err) => {
            console.error("Failed to load conversations list:", err);
            setFetchError("Failed to load conversations list.");
        },
    });

    useEffect(() => {
        if (!convoData?.queryConversation) return;

        setConversations(prev => {
            const map = new Map(prev.map((c) => [c.id, c]));
            convoData.queryConversation.forEach((c: Conversation) => {
                map.set(c.id, { ...map.get(c.id), ...c });
            });

            return Array.from(map.values()).sort(
                (a, b) =>
                    new Date(b.lastUpdated ?? b.startedAt ?? 0).valueOf() -
                    new Date(a.lastUpdated ?? a.startedAt ?? 0).valueOf()
            );
        });

    }, [convoData]);

    const loadMoreConversations = useCallback(async () => {
        if (!hasMoreConvos || loadingConvos) return;

        try {
            const currentCount = conversations.length;

            await fetchMore({
                variables: {
                    offset: currentCount,
                    limit: 10,
                },
                updateQuery: (prevResult, { fetchMoreResult }) => {
                    if (!fetchMoreResult?.queryConversation?.length) {
                        setHasMoreConvos(false);
                        return prevResult;
                    }
                    return {
                        queryConversation: [
                            ...prevResult.queryConversation,
                            ...fetchMoreResult.queryConversation,
                        ],
                    };
                },
            });
        } catch (err) {
            console.error("Error fetching more conversations:", err);
        }
    }, [conversations, hasMoreConvos, loadingConvos, fetchMore]);

    const throttledLoadMoreConversations = useMemo(
        () => throttle(loadMoreConversations, 1000),
        [loadMoreConversations]
    );

    const [fetchConversation] = useLazyQuery(GET_CONVERSATION, {
        fetchPolicy: "network-only",
        onCompleted: (resp) => {
            const conv = resp?.getConversation;
            if (conv) {
                const merged = transformConversationMessages(conv.messages ?? [], conv.webchatMessages ?? []);
                conversationCache.current[conv.id] = merged;
                writeConversationMessagesToCache(conv.id, merged, "append");
                setConversations((prev) => {
                    const found = prev.find((c) => c.id === conv.id);
                    if (!found) {
                        return [...prev,
                            {
                                ...conv, lastMessage: conv.lastMessage || "",
                                tag: conv?.tag ? { __typename: "Tag", id: conv.tag.id, name: conv.tag.name } : null
                            }
                        ];
                    } else {
                        return prev.map((c) =>
                            c.id === conv.id ? {
                                ...c, ...conv, lastMessage: conv.lastMessage || "",
                                tag: conv?.tag ? {__typename: "Tag", id: conv.tag.id, name: conv.tag.name } : null
                            } : c
                        );
                    }
                });
                updateLocalCacheWithConversation(client.cache, conv, 10);
            }
        },
        onError: (err) => {
            console.error("Failed to fetch conversation details:", err);
            setFetchError("Error fetching conversation details.");
        },
    });

    const handleServerEvent = useCallback(async (rawData: any) => {
        try {
            const parsed = typeof rawData === "string" ? JSON.parse(rawData) : rawData;
            switch (parsed.type) {
                case "conversation_started":
                    if (!parsed.conversationId) {
                        console.error("No conversationId from server conversation_started.");
                        return;
                    }
                    const participantIds = parsed.participants || [];
                    const webchatParticipantIds = parsed.webchatParticipants || [];

                    let newRecipientId: string | null = null;

                    if (webchatParticipantIds.length > 0) {
                        newRecipientId = webchatParticipantIds[0];
                    } else if (participantIds.length > 0) {
                        newRecipientId =
                            participantIds.length === 1
                                ? participantIds[0]
                                : participantIds.find((id: string) => id !== userId) ?? participantIds[0];
                    }

                    setActiveRecipientId(newRecipientId);
                    setActiveConversationId(parsed.conversationId);

                    client
                        .query({
                            query: GET_CONVERSATION,
                            variables: { id: parsed.conversationId },
                            fetchPolicy: "network-only",
                        })
                        .then((resp) => {
                            const conv = resp.data?.getConversation;
                            if (conv) {
                                const merged = transformConversationMessages(
                                    conv.messages ?? [],
                                    conv.webchatMessages ?? []
                                );
                                conversationCache.current[conv.id] = merged;
                                writeConversationMessagesToCache(conv.id, merged, "append");
                                setConversations((prev) => {
                                    const found = prev.find((c) => c.id === conv.id);
                                    if (!found) {
                                        return [...prev, conv];
                                    }
                                    return prev.map((c) =>
                                        c.id === conv.id ? { ...c, ...conv } : c
                                    );
                                });
                                pushConversationToTop(setConversations, parsed.conversationId, "", parsed.startedAt, convoListRef);
                                updateLocalCacheWithConversation(client.cache, conv, 10);
                            }
                        })
                        .catch((err) => {
                            console.error("Failed to fetch conversation details:", err);
                            setFetchError("Error fetching conversation details.");
                        });
                    break;

                case "conversation_ended": {
                    const endedId = parsed.conversationId;
                    if (endedId) {
                        if (endedId === activeConversationId) {
                            setActiveConversationId(null);
                            setDayChunks([]);
                        }

                        setConversations((prev) =>
                            prev.map((c) =>
                                c.id === endedId ? { ...c, ongoing: false } : c
                            )
                        );
                        client.cache.modify({
                            id: client.cache.identify({ __typename: "Conversation", id: endedId }),
                            fields: {
                                ongoing() { return false; }
                            }
                        });
                    }
                    break;
                }

                case "conversation_reopened": {
                    const reopenedId = parsed.conversationId;
                    if (!reopenedId) break;
                    setConversations((prev) =>
                        prev.map((c) => (c.id === reopenedId ? { ...c, ongoing: true } : c))
                    );
                    client.cache.modify({
                        id: client.cache.identify({ __typename: "Conversation", id: reopenedId }),
                        fields: {
                            ongoing() { return true; }
                        }
                    });
                    break;
                }

                case "new_message": {
                    const {
                        id,
                        content,
                        senderId,
                        senderName,
                        timestamp,
                        conversationId,
                        participants,
                        webchatParticipants,
                        conversationType,
                        groupName,
                        groupType,
                        businessLocationId,
                    } = parsed;

                    // If near bottom => auto-scroll
                    let shouldScroll = autoScroll;
                    const listElem = listRef.current?._outerRef as HTMLElement | null;
                    if (listElem) {
                        const nearBottomPx = 100;
                        const spaceRem =
                            listElem.scrollHeight -
                            listElem.scrollTop -
                            listElem.clientHeight;
                        shouldScroll = spaceRem <= nearBottomPx;
                    }

                    let newMsg: MessageType;
                    if (parsed.isWebchat) {
                        newMsg = {
                            __typename: "WebchatMessage",
                            id: id ?? String(Date.now()),
                            content,
                            sender: {
                                __typename: "WebchatUser",
                                id: senderId,
                                name: senderName ?? null,
                            },
                            timestamp,
                            conversationId,
                            businessLocation: businessLocationId ? {
                                __typename: "BusinessLocation", id: businessLocationId
                            } : null,
                        };
                    } else {
                        newMsg = {
                            __typename: "Message",
                            id: id ?? String(Date.now()),
                            content,
                            sender: {
                                __typename: "User",
                                id: senderId,
                                name: senderName ?? null,
                            },
                            timestamp,
                            conversationId,
                            businessLocation: businessLocationId ? {
                                __typename: "BusinessLocation", id: businessLocationId
                            } : null,
                        };
                    }

                    if (conversationId) {
                        const prevMsgs =
                            conversationCache.current[conversationId] ?? [];
                        const merged = [...prevMsgs, newMsg];
                        const uniqueMap = new Map(
                            merged.map((m) => [m.id, m])
                        );
                        conversationCache.current[conversationId] = Array.from(uniqueMap.values()).sort(
                            (a, b) =>
                                new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
                        );
                        writeConversationMessagesToCache(conversationId, [newMsg], "append");
                        setConversations((prev) => {
                            const existing = prev.find((c) => c.id === conversationId);
                            if (!existing) {
                                fetchConversation({ variables: { id: conversationId } }).catch(() => {});
                                const shouldBeUnassigned =
                                    conversationType === "direct" &&
                                    (webchatParticipants?.length ?? 0) > 0;
                                return [
                                    ...prev,
                                    {
                                        __typename: "Conversation",
                                        id: conversationId,
                                        participants: participants?.map((userId: string) => ({
                                            __typename: "User",
                                            id: userId
                                        })) || [],
                                        webchatParticipants: webchatParticipants?.map((wId: string) => ({
                                            __typename: "WebchatUser",
                                            id: wId
                                        })) || [],
                                        type: conversationType,
                                        groupName,
                                        groupType,
                                        ongoing: true,
                                        startedAt: timestamp,
                                        lastUpdated: timestamp,
                                        lastMessage: newMsg.content,
                                        ...(shouldBeUnassigned && {
                                            assigned:   false,
                                            assignedTo: null,
                                        }),
                                    },
                                ];
                            } else {
                                return prev.map((c) => {
                                    const shouldBeUnassigned =
                                        c.id === conversationId &&
                                        (c.assigned === undefined || c.assigned === null) &&
                                        c.type === "direct" &&
                                        (c.webchatParticipants?.length ?? 0) > 0;

                                    return c.id === conversationId ? {
                                        ...c,
                                        type:       conversationType || c.type,
                                        groupName:  groupName        || c.groupName,
                                        groupType:  groupType        || c.groupType,
                                        ongoing:    c.ongoing ?? true,
                                        lastMessage: newMsg.content,
                                        ...(shouldBeUnassigned && {
                                            assigned:   false,
                                            assignedTo: null,
                                        }),
                                    } : c;
                                });
                            }
                        });
                        pushConversationToTop(setConversations, conversationId, newMsg.content, timestamp, convoListRef);
                    }

                    setAutoScroll(shouldScroll);
                    break;
                }

                case "conversation_assigned": {
                    const {
                        conversationId,
                        assignedTo,
                        userName,
                        newParticipantIds,
                        newParticipantNames,
                    } = parsed;

                    const newParticipants = newParticipantIds?.map((id: string, idx: number) => ({
                        __typename: "User",
                        id,
                        name: newParticipantNames?.[idx] || undefined,
                    }));

                    setConversations((prev) =>
                        prev.map((conv) =>
                            conv.id === conversationId ? {
                                ...conv,
                                assigned: true,
                                assignedTo: {
                                    __typename: "User",
                                    id: assignedTo,
                                    name: userName || null,
                                },
                                participants: newParticipants ?? conv.participants,
                            } : conv
                        )
                    );
                    break;
                }

                case "conversation-tagged": {
                    const {
                        conversationId,
                        newGroupConversationId,
                        tag,
                    } = parsed;

                    const tagName = typeof tag === "string" ? tag : tag?.name ?? "";
                    const tagObj: Tag = typeof tag === "string" ? {
                        __typename: "Tag", id: `tag_${tagName.toLowerCase()}`, name: tagName
                    } : tag;

                    if (newGroupConversationId) {
                        const oldBits = client.readFragment<{
                            participants?: Sender[];
                            webchatParticipants?: WebchatSender[];
                            lastMessage?: string | null;
                            startedAt?: string | null;
                            lastUpdated?: string | null;
                        }>({
                            id: client.cache.identify({
                                __typename: "Conversation",
                                id: conversationId,
                            })!,
                            fragment: gql`
                              fragment MiniConv on Conversation {
                                participants { id name }
                                webchatParticipants { id name }
                                lastMessage
                                startedAt
                                lastUpdated
                              }
                            `,
                        });
                        const stub: Conversation = {
                            __typename: "Conversation",
                            id: newGroupConversationId,
                            type: "group",
                            groupName: `${tagName} Group Conversation`,
                            groupType: tagName,
                            ongoing: true,
                            startedAt: oldBits?.startedAt ?? new Date().toISOString(),
                            lastUpdated:
                                oldBits?.lastUpdated ??
                                oldBits?.startedAt ??
                                new Date().toISOString(),
                            lastMessage: oldBits?.lastMessage ?? "",
                            tag: tagObj,
                            participants: oldBits?.participants ?? [],
                            webchatParticipants: oldBits?.webchatParticipants ?? [],
                        };
                        setConversations((prev) => [
                            stub,
                            ...prev.filter((c) => c.id !== conversationId),
                        ]);
                        addGroupConversationStub(client.cache, stub);
                    }

                    if (newGroupConversationId) {
                        fetchConversation({ variables: { id: newGroupConversationId } })
                            .then(({ data }) => {
                                const conv = data?.getConversation as Conversation | undefined;
                                if (!conv) return;
                                setConversations((prev) =>
                                    prev.map((c) => (c.id === conv.id ? { ...conv } : c))
                                );
                                client.cache.modify({
                                    fields: {
                                        queryConversation(existing, { readField }) {
                                            const list = Array.isArray(existing)
                                                ? [...existing]
                                                : existing
                                                    ? [existing]
                                                    : [];
                                            const filtered = list.filter(
                                                ref => readField("id", ref) !== conversationId
                                            );
                                            if (filtered.length === list.length) {
                                                return existing;
                                            }
                                            return filtered;
                                        },
                                    },
                                });
                                const closedCacheId = client.cache.identify({
                                    __typename: "Conversation",
                                    id: conversationId,
                                });
                                if (closedCacheId) client.cache.evict({ id: closedCacheId });
                            })
                            .catch(() => {});
                        setActiveConversationId(newGroupConversationId);
                    } else {
                        setActiveConversationId(conversationId);
                    }
                    break;
                }

                case "conversation_moved_or_copied": {
                    const {
                        success,
                        oldConversationId,
                        newConversationId,
                        newLocationId,
                    } = parsed;
                    if (!success) break;
                    if (newConversationId) {
                        const oldConvFull = client.readFragment<Conversation>({
                            id: client.cache.identify({
                                __typename: "Conversation",
                                id: oldConversationId,
                            })!,
                            fragment: CONV_STUB_FRAGMENT,
                        });
                        if (!oldConvFull) {
                            console.error("[copy] source conversation missing from cache");
                            return;
                        }
                        const clone: Conversation = {
                            ...oldConvFull,
                            id: newConversationId,
                            businessLocation: {
                                __typename: "BusinessLocation",
                                id: newLocationId,
                                name: oldConvFull.businessLocation?.name ?? "",
                            },
                            startedAt: oldConvFull.startedAt ?? new Date().toISOString(),
                                lastUpdated:
                                    oldConvFull?.lastUpdated ??
                                    oldConvFull?.startedAt ??
                                    new Date().toISOString(),
                            lastMessage: oldConvFull?.lastMessage ?? "",
                            assigned: false,
                            assignedTo: null,
                        };
                        addConversationStub(client.cache, clone);

                        setConversations((prev) =>
                            [clone, ...prev.filter((c) => c.id !== newConversationId)].sort(
                                (a, b) =>
                                    new Date(b.lastUpdated ?? b.startedAt ?? 0).valueOf() -
                                    new Date(a.lastUpdated ?? a.startedAt ?? 0).valueOf(),
                            ),
                        );

                        fetchConversation({ variables: { id: newConversationId } })
                            .catch(() => setFetchError("Failed to fetch new conversation"));

                        setActiveConversationId(newConversationId);
                    }
                    break;
                }

                case "error":
                    console.error("Server error event:", parsed.message);
                    setFetchError(parsed.message);
                    break;

                default:
                    console.log("Unknown server event:", parsed);
            }
        } catch (err) {
            console.error("parse WS message error:", err);
        }
    },[userId, activeConversationId, autoScroll, client, writeConversationMessagesToCache, fetchConversation]);

    useEffect(() => {
        handleServerEventRef.current = handleServerEvent;
    }, [handleServerEvent]);

    useEffect(() => {
        if (!sessionToken) {
            if (chatSDKRef.current) {
                chatSDKRef.current.disconnect();
                chatSDKRef.current = null;
            }
            return;
        }
        if (chatSDKRef.current && prevTokenRef.current === sessionToken) {
            return;
        }
        if (chatSDKRef.current && prevTokenRef.current !== sessionToken) {
            chatSDKRef.current.disconnect();
            chatSDKRef.current = null;
        }
        let isMounted = true;
        const sdk = new ChatSDK("ws://localhost:3001", "userToken");
        (async () => {
            try {
                await sdk.connect();
                if (!isMounted) {
                    sdk.disconnect();
                    return;
                }
                chatSDKRef.current = sdk;
                if (!userId) {
                    console.warn("No userId available");
                } else {
                    sdk.sendAuthMessage(userId, "", sessionToken);
                }
                sdk.on("message", ((event: MessageEvent) => {
                    handleServerEventRef.current(event.data);
                    }) as (...args: unknown[]) => void
                );
            } catch (err) {
                console.error("ChatSDK connect error:", err);
                setFetchError("Failed to connect to WebSocket.");
            }
        })();
        return () => {
            isMounted = false;
            sdk.disconnect();
        };
    }, [userId, sessionToken]);

    const computeFlatMessages = useCallback(() => {
        const flattened: MessageType[] = [];
        dayChunks.forEach((c) => flattened.push(...c.messages));
        return flattened;
    }, [dayChunks]);

    useEffect(() => {
        setFlatMessages(computeFlatMessages());
    }, [computeFlatMessages]);

    useLayoutEffect(() => {
        if (!listRef.current) return;
        const listElem = listRef.current._outerRef as HTMLElement | null;
        if (!listElem) return;

        // restore old scroll offset if older
        if (oldScrollOffsetRef.current > 0) {
            listElem.scrollTop = oldScrollOffsetRef.current;
            oldScrollOffsetRef.current = 0;
        }

        // auto-scroll if needed
        if (autoScroll && flatMessages.length > 0) {
            listRef.current.scrollToItem(flatMessages.length - 1, "end");
        }
    }, [flatMessages, autoScroll]);

    const loadOlderMessages = async () => {
        if (!activeConversationId) return;
        const { allMessagesLoaded, oldestLoadedDate } = getConvState(activeConversationId);
        if (allMessagesLoaded || fetchingOlder || !oldestLoadedDate) return;
        setFetchingOlder(true);

        const listElem = listRef.current?._outerRef as HTMLElement | null;
        if (listElem) {
            oldScrollOffsetRef.current = listElem.scrollTop;
        }
        // Return the promise so it isn't "ignored"
        return fetchOlderConversationMessages({
            variables: { conversationId: activeConversationId, beforeDate: oldestLoadedDate.toISOString() },
        });
    };

    const onScrollThrottled = throttle(
        (props: { scrollOffset: number; scrollDirection: "forward" | "backward" }) => {
            if (props.scrollDirection === "backward" && props.scrollOffset < 50) {
                void loadOlderMessages();
            }
        },
        50
    );

    const handleItemsRendered = useCallback(
        ({ visibleStopIndex }: { visibleStopIndex: number }) => {
            if (visibleStopIndex >= flatMessages.length - 1) {
                setAutoScroll(true);
                if (userId && !readHasSeenLatestFromCache(userId)) {
                    markUserHasSeenLatestMessage(userId, true)
                        .then(() => {
                            const seen = readHasSeenLatestFromCache(userId);
                            console.log(
                                "After scrolling to bottom, user hasSeenLatestMessage =",
                                seen
                            );
                        })
                        .catch((err) => {
                            console.error("Error marking user as seen after scroll:", err);
                        });
                }
            } else {
                setAutoScroll(false);
            }
        },
        [userId, flatMessages.length, markUserHasSeenLatestMessage, readHasSeenLatestFromCache]
    );

    const handleSendMessage = () => {
        if (!chatSDKRef.current) {
            setFetchError("ChatSDK not ready");
            return;
        }
        if (!chatInput.trim()) return;

        if (!userId) {
            console.warn("No userId in session; cannot send message");
            return;
        }

        if (!activeRecipientId) {
            console.warn("No recipient specified for the message.");
            return;
        }

        try {
            chatSDKRef.current.sendMessage(
                userId,
                activeRecipientId,
                activeConversationId,
                null,
                currentBusinessLocationId,
                chatInput
            );

            const activeConvObj = conversations.find(c => c.id === activeConversationId);
            const isWebchatUserRecipient = !!activeConvObj?.webchatParticipants?.some(
                w => w.id === activeRecipientId
            );
            const shouldAssign =
                !!activeConvObj &&
                activeConvObj.type === "direct" &&
                !activeConvObj.assigned &&
                (activeConvObj.webchatParticipants?.length ?? 0) > 0;

            const nowISO = new Date().toISOString();

            // local optimistic
            const newMsg: MessageType = {
                __typename: "Message",
                id: String(Date.now()),
                content: chatInput,
                timestamp: nowISO,
                sender: {
                    __typename: "User",
                    id: userId,
                    name: session?.user?.name ?? "Unknown",
                },
                recipient: !isWebchatUserRecipient
                    ? {
                        __typename: "User",
                        id: activeRecipientId,
                        name: "RecipientNameOrNull",
                    }
                    : null,
                webchatUserRecipient: isWebchatUserRecipient
                    ? {
                        __typename: "WebchatUser",
                        id: activeRecipientId,
                        name: "WebchatUserNameOrNull",
                    }
                    : null,
                businessLocation: currentBusinessLocationId
                    ? {
                        __typename: "BusinessLocation",
                        id: currentBusinessLocationId,
                        ...(activeConvObj?.businessLocation?.name ? { name: activeConvObj.businessLocation.name } : {}),
                    }
                    : null,
                conversationId: activeConversationId ?? undefined,
            };
            if (activeConversationId) {
                const prevMsgs = conversationCache.current[activeConversationId] ?? [];
                const merged = [...prevMsgs, newMsg];
                const uniqueMap = new Map(merged.map((m) => [m.id, m]));
                conversationCache.current[activeConversationId] = Array.from(uniqueMap.values()).sort(
                    (a, b) =>
                        new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
                );
                writeConversationMessagesToCache(
                    activeConversationId,
                    [newMsg],
                    "append"
                );
                setConversations((prev) =>
                    prev.map((c) => {
                        if (c.id !== activeConversationId) return c;
                        return {
                            ...c,
                            lastMessage: chatInput,
                            lastUpdated: nowISO,
                            ...(shouldAssign && {
                                assigned: true,
                                assignedTo: { __typename: "User", id: userId },
                            }),
                        };
                    })
                );
                pushConversationToTop(
                    setConversations,
                    activeConversationId,
                    chatInput,
                    nowISO,
                    convoListRef
                );
                try {
                    const convCacheId = client.cache.identify({
                        __typename: "Conversation",
                        id: activeConversationId,
                    });
                    if (convCacheId) {
                        client.cache.modify({
                            id: convCacheId,
                            fields: {
                                lastMessage() {
                                    return chatInput;
                                },
                                lastUpdated() {
                                    return nowISO;
                                },
                                ...(shouldAssign && {
                                    assigned() {
                                        return true;
                                    },
                                    assignedTo() {
                                        return { __typename: "User", id: userId };
                                    },
                                }),
                            },
                        });
                    }
                } catch (err) {
                    console.warn("Could not write lastMessage to cache:", err);
                }
            }
            setChatInput("");
        } catch (err) {
            console.error("Send message error:", err);
            setFetchError("Failed to send message.");
        }
    };

    // Simulate the selection to start a conversation with an external contact
    const chooseWebchat = Math.random() < 0.5;

    const handleStartConversation = () => {
        if (!chatSDKRef.current) {
            setFetchError("ChatSDK not ready");
            return;
        }
        if (!userId) {
            console.warn("No userId to start conversation");
            return;
        }
        if (chooseWebchat) {
            const randomWebchatContact =
                webchatContacts[Math.floor(Math.random() * webchatContacts.length)];

            if (!randomWebchatContact) {
                console.warn("No webchat contacts found");
                return;
            }

            chatSDKRef.current.startConversation([userId], {
                senderId: userId,
                webchatParticipants: [randomWebchatContact.id],
                businessLocationId: currentBusinessLocationId
            });
        } else {
            chatSDKRef.current.startConversation([userId, userId2], {
                senderId: userId,
                businessLocationId: currentBusinessLocationId
            });
        }
    };

    const handleEndConversation = () => {
        if (!chatSDKRef.current) {
            setFetchError("ChatSDK not ready");
            return;
        }
        if (!activeConversationId) return;

        chatSDKRef.current.endConversation(activeConversationId);
        setActiveConversationId(null);
        setDayChunks([]);
    };

    const handleSelectConversation = (conversationId: string) => {
        if (activeConversationId === conversationId) return;
        setActiveConversationId(conversationId);
        const conv = conversations.find((c) => c.id === conversationId);
        if (conv) {
            if (
                conv.userConversations?.some(
                    (uc) => uc.user.id === userId && uc.hasSeenLatest === false
                )
            ) {
                markConversationAsRead(conv.id).then();
            }
            let recipientId: string | null = null;
            if (conv.webchatParticipants?.length === 1) {
                recipientId = conv.webchatParticipants[0].id;

            } else if (conv.type === "direct" && conv.participants?.length === 2) {
                const other = conv.participants.find(p => p.id !== userId);
                if (other) recipientId = other.id;
            }
            setActiveRecipientId(recipientId);
            const cachedMessages = conversationCache.current[conversationId];
            if (cachedMessages?.length) {
                const chunked = chunkMessagesByDay(cachedMessages);
                setDayChunks(chunked);
                setFlatMessages(cachedMessages);
            } else {
                setDayChunks([]);
                setFlatMessages([]);
            }
            setConversationStates((prev) => {
                const existingState = prev[conversationId];
                if (!existingState) {
                    return {
                        ...prev,
                        [conversationId]: {
                            oldestLoadedDate: null,
                            allMessagesLoaded: false
                        },
                    };
                } else {
                    return {
                        ...prev,
                        [conversationId]: {
                            ...existingState,
                            allMessagesLoaded: false
                        },
                    };
                }
            });
        } else {
            console.warn(`No conversation found with ID: ${conversationId}`);
            setDayChunks([]);
            setFlatMessages([]);
        }
    };

    const handleAssignConversation = () => {
        if (!activeConversationId || !chatSDKRef.current) {
            console.log("No active conversation or ChatSDK not ready");
            return;
        }
        chatSDKRef.current.assignConversationToUser(activeConversationId, userId2);
        setConversations((prev) =>
            prev.map((c) =>
                c.id === activeConversationId ? {
                    ...c,
                    assigned: true,
                    assignedTo: {
                        __typename: 'User',
                        id: userId2,
                    }
                } : c
            )
        );
    };

    const handleTagConversation = (conversationId: string | null, businessLocationId: string, tagValue: string) => {
        if (!chatSDKRef.current) {
            console.log("ChatSDK not ready.");
            return;
        }
        if (!conversationId) {
            console.log("No active conversation to tag.");
            return;
        }

        // immediate local update (optimistic)
        setConversations((prev) =>
            prev.map((c) => (c.id === conversationId ? {
                ...c,
                groupName: `${tagValue} Group Conversation`,
                groupType: tagValue,
                tag: { __typename: "Tag", id: `tag_${tagValue.toLowerCase()}`, name: tagValue },
            } : c))
        );

        // then server call
        chatSDKRef.current.tagConversation({ id: conversationId }, businessLocationId, tagValue);
    };

    async function handleMoveOrCopyConversation() {
        if (!activeConversationId) {
            setFetchError("No active conversation selected.");
            return;
        }
        if (!selectedLocationId) {
            setFetchError("Please pick a location first.");
            return;
        }
        if (!chatSDKRef.current) {
            setFetchError("ChatSDK not ready.");
            return;
        }

        setFetchError(null);

        try {
            chatSDKRef.current.moveOrCopyConversation(
                activeConversationId,
                selectedLocationId,
                shareOldMessages,
                {senderId: userId}
            );
            console.log("moveOrCopyConversation triggered (client side).");
        } catch (err: any) {
            console.error("Error calling moveOrCopyConversation:", err);
            setFetchError(String(err));
        }
    }

    const filteredConversations = useMemo(() => {
        const byFilter = conversations.filter((conv) => {
            const isUnassigned = conv.assigned === false;
            const isMine = conv.assigned === true && conv.assignedTo?.id === userId;

            let assignmentPass: boolean;
            switch (conversationFilter) {
                case "Unassigned":
                    assignmentPass = isUnassigned;
                    break;
                case "Mine":
                    assignmentPass = isMine;
                    break;
                case "Other":
                    assignmentPass = !isUnassigned && !isMine;
                    break;
                case "All":
                default:
                    assignmentPass = true;
                    break;
            }
            const ongoingPass =
                ongoingFilter === "Open"
                    ? conv.ongoing !== false
                    : ongoingFilter === "Closed"
                    ? conv.ongoing === false
                    : true;

            return assignmentPass && ongoingPass;
        });

        return byFilter.sort(
            (a, b) =>
                new Date(b.lastUpdated ?? b.startedAt ?? 0).getTime() -
                new Date(a.lastUpdated ?? a.startedAt ?? 0).getTime()
        );
    }, [conversations, conversationFilter, ongoingFilter, userId]);

    const handleCloseConversation = useCallback(() => {
        if (!chatSDKRef.current || !activeConversationId) {
            console.log("No chatSDK or no activeConversation");
            return;
        }
        chatSDKRef.current.endConversation(activeConversationId);
    }, [activeConversationId]);

    const handleReopenConversation = useCallback(() => {
        if (!chatSDKRef.current || !activeConversationId) {
            console.log("No chatSDK or no activeConversation");
            return;
        }
        chatSDKRef.current.reopenConversation(activeConversationId);
    }, [activeConversationId]);

    const handleConversationCheckbox = (conversationId: string) => {
        setSelectedConversations((prev) => {
            const newSet = new Set(prev);
            if (newSet.has(conversationId)) {
                newSet.delete(conversationId);
            } else {
                newSet.add(conversationId);
            }
            return newSet;
        });
    };

    const updateHasSeenLatestInCache = useCallback(
        (
        cache: ApolloCache<any>,
        data: any,
        convIds: string[],
        conversations: Conversation[],
        userId: string,
        hasSeen: boolean
    ) => {
            if (!data?.bulkUpdateConversationsReadStatus) return;

            convIds.forEach((convId) => {
                const conv = conversations.find((c) => c.id === convId);
                if (!conv) return;

                if (!conv.userConversations) return;

                const link = conv.userConversations.find((uc) => uc.user.id === userId);
                if (!link) return;

                const userConvCacheId = cache.identify({
                    __typename: "UserConversation",
                    id: link.id,
                });
                if (!userConvCacheId) return;

                cache.modify({
                    id: userConvCacheId,
                    fields: {
                        hasSeenLatest: (_existing, {readField}) => {
                            readField<boolean>("hasSeenLatest");
                            return hasSeen;
                        },
                    },
                });
            });
        },
        []
    );

    const [bulkUpdateConversationsReadStatus] = useMutation(BULK_UPDATE_CONVERSATIONS_READ_STATUS);

    const markConversationAsRead = useCallback(
        async (convId: string) => {
            if (!userId) return;
            try {
                await bulkUpdateConversationsReadStatus({
                    variables: { userId, convIds: [convId], hasSeen: true },
                    optimisticResponse: {
                        bulkUpdateConversationsReadStatus: {
                            __typename: "BulkUpdateResult",
                            updatedCount: 1,
                        },
                    },
                    update: (cache, { data }) => {
                        updateHasSeenLatestInCache(
                            cache,
                            data,
                            [convId],
                            conversations,
                            userId,
                            true
                        );
                    },
                });
            } catch (err) {
                console.error("markConversationAsRead error:", err);
            }
        },
        [bulkUpdateConversationsReadStatus, conversations, updateHasSeenLatestInCache, userId]
    );

    async function handleBulkMarkAsRead() {
        if (selectedConversations.size === 0) return;
        if (!userId) {
            console.error("No userId; cannot bulk mark conversations as read.");
            return;
        }
        const convIds = Array.from(selectedConversations);

        try {
            await bulkUpdateConversationsReadStatus({
                variables: {
                    userId,
                    convIds,
                    hasSeen: true,
                },
                optimisticResponse: {
                    bulkUpdateConversationsReadStatus: {
                        __typename: "BulkUpdateResult",
                        updatedCount: convIds.length,
                    },
                },
                update: (cache, { data }) => {
                    updateHasSeenLatestInCache(
                        cache,
                        data,
                        convIds,
                        conversations,
                        userId,
                        true
                    );
                },
            });
            setSelectedConversations(new Set());
            setFetchError(null);
        } catch (err: any) {
            console.error("Error bulk marking as read:", err);
            setFetchError("Failed to mark conversations as read");
        }
    }

    async function handleBulkMarkAsUnread() {
        if (selectedConversations.size === 0) return;
        if (!userId) {
            console.error("No userId; cannot bulk mark conversations as unread.");
            return;
        }
        const convIds = Array.from(selectedConversations);

        try {
            await bulkUpdateConversationsReadStatus({
                variables: {
                    userId,
                    convIds,
                    hasSeen: false,
                },
                optimisticResponse: {
                    bulkUpdateConversationsReadStatus: {
                        __typename: "BulkUpdateResult",
                        updatedCount: convIds.length,
                    },
                },
                update: (cache, { data }) => {
                    updateHasSeenLatestInCache(
                        cache,
                        data,
                        convIds,
                        conversations,
                        userId,
                        false
                    );
                },
            });
            setSelectedConversations(new Set());
            setFetchError(null);
        } catch (err) {
            console.error("Error bulk marking as unread:", err);
            setFetchError("Failed to mark conversations as unread");
        }
    }

    const ROW_HEIGHT = 100;
    const renderConversationRow = ({
        index,
        style,
        data,
    }: {
        index: number;
        style: React.CSSProperties;
        data: Conversation[];
    }) => {
        const conv = data[index];
        if (!conv) {
            return <div style={style}>Loading...</div>;
        }

        const showTitle = conv.groupName
            ? `${conv.groupName} - ${conv.groupType}`
            : `Conversation ID: ${conv.id}`;

        const isSelected = selectedConversations.has(conv.id);

        return (
            <div
                key={conv.id}
                style={style}
                onClick={!bulkActions ? () => handleSelectConversation(conv.id) : undefined}
                className={cn(
                    "p-2 my-2 flex items-center rounded cursor-pointer",
                    conv.id === activeConversationId ? "bg-gray-400" : "bg-gray-200"
                )}
            >
                {bulkActions && (
                    <input
                        type="checkbox"
                        checked={isSelected}
                        onClick={(e) => e.stopPropagation()}
                        onChange={() => handleConversationCheckbox(conv.id)}
                        className="self-center h-5 w-5 mr-3 accent-[#40F440]"
                        style={{ color: "#000000" }}
                    />
                )}

                <div className="flex-1">
                    <div className="font-bold">{showTitle}</div>
                    <div className="text-sm text-gray-600">
                        {conv.lastMessage || "No messages yet"}
                    </div>
                    {conv.businessLocation && (
                        <div className="text-xs text-gray-500">
                            Location: {conv.businessLocation.name || conv.businessLocation.id}
                        </div>
                    )}
                    {conv.tag && (
                        <div className="text-xs italic text-blue-700">Tag: {conv.tag.name}</div>
                    )}
                </div>
            </div>
        );
    };

    const onConvoItemsRendered = useCallback(
        ({ visibleStopIndex }: { visibleStopIndex: number }) => {
            if (visibleStopIndex >= filteredConversations.length - 2) {
                throttledLoadMoreConversations().then();
            }
        },
        [filteredConversations.length, throttledLoadMoreConversations]
    );

    const ChatRow: FC<{ message: MessageType }> = ({ message }) => {
        const rowRef = useRef<HTMLDivElement | null>(null);

        useEffect(() => {
            const el = rowRef.current;
            if (!el) return;
            if (!observerRefMap.current[message.id]) {
                observerRefMap.current[message.id] = new ResizeObserver((entries) => {
                    for (const entry of entries) {
                        if (entry.contentRect.height > 0) {
                            sizeMapRef.current[message.id] = entry.contentRect.height;
                            listRef.current?.resetAfterIndex(0);
                        }
                    }
                });
            }
            const observer = observerRefMap.current[message.id];
            observer.observe(el);

            return () => {
                observer.unobserve(el);
            };
        }, [message.id]);

        const wrapperClasses = cn(
            "flex",
            message.isMe ? "justify-end" : "justify-start",
            "mt-[5px]",
            "mb-[15.63px]",
            "px-[24.7px]"
        );

        const bubbleClasses = cn(
            "max-w-[80%]",
            "break-words",
            "flex-shrink-0",
            "pl-[12px]",
            "pr-[18px]",
            "py-[12px]",
            "font-sans",
            "text-[14px]",
            "leading-normal",
            message.isMe
                ?
                "bg-[#631363] text-white rounded-[12px_12px_0_12px]"
                : "bg-[#40F440] text-black rounded-[12px_12px_12px_0]"
        );

        return (
            <div ref={rowRef} className={wrapperClasses}>
                <div className={bubbleClasses}>
                    {message.content}
                </div>
            </div>
        );
    };

    const renderRow = ({
        index,
        style,
    }: {
        index: number;
        style: React.CSSProperties;
    }) => {
        const msg = flatMessages[index];
        return (
            <div style={style}>
                <ChatRow message={msg} />
            </div>
        );
    };

    const getItemSize = (index: number) => {
        const msg = flatMessages[index];
        return sizeMapRef.current[msg.id] ?? 60;
    };

    const activeConv = useMemo(() => {
        return conversations.find((c) => c.id === activeConversationId);
    }, [conversations, activeConversationId]);

    if (initialError) {
        return (
            <div className="text-red-600">
                Error loading messages: {initialError.message}
            </div>
        );
    }
    if (errorConvos) {
        return (
            <div className="text-red-600">
                Error loading conversations: {errorConvos.message}
            </div>
        );
    }

    const { allMessagesLoaded: activeConvAllLoaded } =
        activeConversationId ? getConvState(activeConversationId) : { allMessagesLoaded: false };

    return (
        <div className="flex flex-col w-full h-full p-2 border-2 border-black">
            <h2 className="text-xl font-bold mb-2">Inbox</h2>

            {/*
              Toolbar:
              - Start or end a direct conversation
              - Filter buttons ("All", "Unassigned", etc.)
              - Assign the active conversation to a user
              - Tag the active conversation as Service or Support
              - Toggle bulk actions button
            */}
            <div className="mb-4 flex flex-wrap gap-4 items-center">
                <button
                    onClick={handleStartConversation}
                    className="px-3 py-1 bg-[#E0E0E0] text-black rounded"
                >
                    Start Direct Conversation
                </button>
                <button
                    onClick={handleEndConversation}
                    className="px-3 py-1 bg-[#E0E0E0] text-black rounded"
                >
                    End Direct Conversation
                </button>

                {/* Assignment Filter */}
                <div className="flex items-center gap-2">
                    <label>Assignment:</label>
                    <select
                        value={conversationFilter}
                        onChange={(e) =>
                            setConversationFilter(e.target.value as "All" | "Unassigned" | "Mine" | "Other")
                        }
                        className="border p-1 rounded"
                    >
                        <option value="All">All</option>
                        <option value="Unassigned">Unassigned</option>
                        <option value="Mine">Mine</option>
                        <option value="Other">Other</option>
                    </select>
                </div>

                {/* Status Filter */}
                <div className="flex items-center gap-2">
                    <label>Status:</label>
                    <select
                        value={ongoingFilter}
                        onChange={(e) =>
                            setOngoingFilter(e.target.value as "Open" | "Closed")
                        }
                        className="border p-1 rounded"
                    >
                        <option value="Open">Open</option>
                        <option value="Closed">Closed</option>
                    </select>
                </div>

                {/* Conversation Actions */}
                <div className="flex items-center gap-2">
                    <label>Conversation Actions:</label>
                    <select
                        onChange={(e) => {
                            if (e.target.value === "close") {
                                handleCloseConversation();
                            } else if (e.target.value === "reopen") {
                                handleReopenConversation();
                            }
                            e.target.value = "";
                        }}
                    >
                        <option value="">--Pick Action--</option>
                        <option value="close" disabled={!activeConv?.ongoing}>
                            Close
                        </option>
                        <option value="reopen" disabled={activeConv?.ongoing}>
                            Reopen
                        </option>
                    </select>
                </div>

                {/* Assign the current conversation to a user */}
                <button
                    onClick={handleAssignConversation}
                    disabled={!activeConversationId}
                    className="px-3 py-1 bg-[#631363] text-white rounded"
                >
                    Assign
                </button>

                {/* Quick conversation tagging buttons, if an active conversation is selected */}
                <div className="ml-4 flex items-center">
                    <span className="mr-2">Tag this Conversation:</span>
                    <button
                        onClick={() => handleTagConversation(activeConversationId, currentBusinessLocationId, "Service")}
                        className="p-1 bg-[#1E7FC6] text-white rounded mr-2"
                    >
                        Service
                    </button>
                    <button
                        onClick={() => handleTagConversation(activeConversationId, currentBusinessLocationId, "Support")}
                        className="p-1 bg-[#3B9E71] text-white rounded"
                    >
                        Support
                    </button>
                </div>
                {/* Toggle Bulk Actions */}
                <button onClick={() => setBulkActions(!bulkActions)}>
                    {bulkActions ? "Cancel Bulk Actions" : "Bulk Actions"}
                </button>
                {/* Only show the "Mark Selected" button when in bulk actions */}
                {bulkActions && (
                    <>
                        <button onClick={handleBulkMarkAsRead} className="px-3 py-1 bg-[#3D3D3D] text-white rounded">
                            Mark Selected as Read
                        </button>
                        <button onClick={handleBulkMarkAsUnread}
                                className="px-3 py-1 bg-[#3D3D3D] text-white rounded ml-2">
                            Mark Selected as Unread
                        </button>
                    </>
                )}
            </div>

            {/* Error Message */}
            {fetchError && (
                <div className="bg-red-100 text-red-700 p-2 rounded mb-2">
                    {fetchError}
                </div>
            )}

            {/* Main layout: Left = Conversation List, Right = Chat Area */}
            <div className="flex" style={{height: 600}}>
                {/* Conversation List */}
                <div className="border-2 border-gray-300 w-1/3 mr-2">
                    {loadingConvos && conversations.length === 0 ? (
                        <div>Loading conversations...</div>
                    ) : (
                        <FixedSizeList
                            ref={convoListRef}
                            height={600}
                            itemCount={filteredConversations.length}
                            itemSize={ROW_HEIGHT}
                            itemData={filteredConversations}
                            itemKey={(idx: number, data: Conversation[]) => data[idx].id}
                            onItemsRendered={onConvoItemsRendered}
                            width="100%"
                        >
                            {renderConversationRow}
                        </FixedSizeList>
                    )}
                </div>

                {/* Chat Area */}
                <div className="flex-1 flex flex-col border-2 border-gray-300">
                    {flatMessages.length === 0 && initialLoading && (
                        <div className="p-2 text-gray-600">Loading messages...</div>
                    )}
                    {!activeConversationId ? (
                        <div className="m-2 text-gray-500 italic">
                            Select or start a conversation
                        </div>
                    ) : (
                        <>
                            {/* Scrollable Message List */}
                            <div className="flex-1 overflow-auto">
                                <List
                                    ref={listRef}
                                    height={400}
                                    itemCount={flatMessages.length}
                                    itemSize={getItemSize}
                                    width={"100%"}
                                    onItemsRendered={handleItemsRendered}
                                    onScroll={onScrollThrottled}
                                    className="overflow-y-auto"
                                >
                                    {renderRow}
                                </List>
                            </div>

                            {/* Move/Copy and Send Message Row */}
                            <div className="p-2 flex items-center border-t border-gray-300">
                                {/* Move/Copy controls */}
                                <div className="flex flex-col mr-4">
                                    <label className="font-semibold">New Location:</label>
                                    <select
                                        value={selectedLocationId ?? ""}
                                        onChange={(e) => setSelectedLocationId(e.target.value)}
                                        className="border p-1 my-1"
                                    >
                                        <option value="">--Choose--</option>
                                        {allLocations.map((loc) => (
                                            <option key={loc.id} value={loc.id}>
                                                {loc.name || loc.id}
                                            </option>
                                        ))}
                                    </select>

                                    <div className="flex items-center mb-1">
                                        <input
                                            type="checkbox"
                                            id="shareOldMessages"
                                            className="mr-1 accent-[#40F440]"
                                            style={{ color: "#000000" }}
                                            checked={shareOldMessages}
                                            onChange={(e) => setShareOldMessages(e.target.checked)}
                                        />
                                        <label htmlFor="shareOldMessages" className="text-sm">
                                            Share Old Messages?
                                        </label>
                                    </div>

                                    <button
                                        onClick={handleMoveOrCopyConversation}
                                        className="px-3 py-1 bg-[#631363] text-white rounded"
                                    >
                                        Move/Copy
                                    </button>
                                </div>
                                {/* Message Input and Send Button */}
                                <div className="p-2 flex items-center">
                                    <input
                                        type="text"
                                        className="flex-1 mr-2 p-2 border rounded"
                                        value={chatInput}
                                        onChange={(e) => {
                                            setChatInput(e.target.value);
                                            setFetchError(null);
                                        }}
                                        placeholder="Type a message"
                                    />
                                    <button
                                        onClick={handleSendMessage}
                                        className="px-4 py-2 bg-[#40F440] text-white rounded"
                                    >
                                        Send
                                    </button>
                                </div>
                            </div>
                        </>
                    )}
                </div>
            </div>

            {activeConvAllLoaded && activeConversationId && (
                <div className="text-sm text-gray-500 italic mt-2">
                    You have reached the oldest messages.
                </div>
            )}
        </div>
    );
};

export default InboxView;
