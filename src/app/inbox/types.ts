export type UpdateUserHasSeenLatestData = {
    __typename: "User"
    id: string;
    hasSeenLatestMessage: boolean;
}

export type Sender = {
    __typename: "User";
    id: string;
    name?: string;
};

export type WebchatSender = {
    __typename: "WebchatUser";
    id: string;
    name?: string;
};

export type CrmCompany = {
    __typename: "crmCompany";
    id: string;
    user?: Sender;
    name: string;
    business: string;
    size: string;
    address: string;
    city: string;
    zipCode: string;
    state: string;
    website: string;
    linkedin: string;
    logo: string;
    phoneNumber: string;
    accountManager: string;
    contacts?: CrmContact[];
    deals?: CrmDeal[];
};

export type CrmDeal = {
    __typename: "crmDeal";
    id: string;
    dealName: string;
    user?: Sender;
    company: CrmCompany;
    startAt: string;
    description: string;
    stage: string;
    type: string;
    amount: number;
};

export type CrmContact = {
    __typename: "crmContact";
    id: string;
    user?: Sender;
    firstName: string;
    lastName: string;
    company: CrmCompany;
    email: string;
    phoneNumber_1: string;
    phoneNumber_2: string;
    background: string;
    logo: string[];
    tag: string;
    hasNewsLetter: boolean;
    title: string;
    crmContactConversations?: Conversation[];
};

export type Contact = {
    __typename: "Contact";
    id: string;
    displayName?: string | null;
    avatarUrl?: string | null;
    createdAt?: string | null;
    updatedAt?: string | null;
    user?: Sender;
    webchatUser?: WebchatSender;
    crmContact?: CrmContact;
    userContacts?: Sender;
};

export type Thread = {
    __typename: "Thread";
    id: string;
    participants: Sender[];
    webchatParticipants?: WebchatSender[];
    messages: Message[];
    webchatMessages?: WebchatMsg[];
    parentConversation: Conversation;
    topic: string;
    startedAt: string;
    lastUpdated: string;
};

export type Team = {
    __typename: "Team";
    id: string;
    title?: string;
    conversation?: Conversation;
    users?: Sender[];
    businessLocation?: BusinessLocation;
};

export type BusinessLocation = {
    __typename: "BusinessLocation";
    id: string;
    name?: string;
    address?: string;
};

export type Tag = {
    __typename: "Tag";
    id?: string;
    name?: string;
};

export type Message = {
    __typename: "Message";
    id: string;
    content: string;
    sender?: Sender;
    recipient?: Sender | null;
    webchatUserRecipient?: WebchatSender | null;
    timestamp: string;
    isMe?: boolean;
    conversationId?: string;
    businessLocation?: BusinessLocation | null;
};

export type WebchatMsg = {
    __typename: "WebchatMessage";
    id: string;
    content: string;
    sender: WebchatSender;
    recipient?: Sender | null;
    timestamp: string;
    isMe?: boolean;
    conversationId?: string;
    businessLocation?: BusinessLocation | null;
};

export type MessageType = Message | WebchatMsg;

export interface UserConversation {
    __typename?: "UserConversation";
    id: string;
    user: Sender;
    hasSeenLatest?: boolean;
}

export interface Conversation {
    __typename: "Conversation";
    id: string;
    participants: Sender[];
    webchatParticipants?: WebchatSender[];
    crmContactParticipants?: CrmContact[];
    messages?: Message[];
    webchatMessages?: WebchatMsg[];
    type: string;
    groupName?: string | null;
    groupType?: string | null;
    ongoing?: boolean;
    startedAt?: string;
    lastUpdated?: string | null;
    lastMessage?: string | null;
    thread?: Thread;
    team?: Team;
    businessLocation?: BusinessLocation;
    tag?: Tag | null;
    assigned?: boolean;
    assignedTo?: Sender | null;
    userConversations?: UserConversation[];
}

export interface DayChunk {
    day: string;
    messages: MessageType[];
}
