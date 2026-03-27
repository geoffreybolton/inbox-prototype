"use client";
import React from 'react';
import InboxView from './components/InboxView';

const Inbox: React.FC = () => {
    return (
        <main className="min-h-screen flex justify-center items-center bg-gray-100">
            <InboxView />
        </main>
    );
};

export default Inbox;
