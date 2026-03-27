declare module 'multiparty' {
    import { IncomingMessage } from 'http';
    import { EventEmitter } from 'events';

    interface FormOptions {
        maxFields?: number;
        maxFieldsSize?: number;
        uploadDir?: string;
        encoding?: string;
        maxFilesSize?: number;
        autoFields?: boolean;
        autoFiles?: boolean;
    }

    interface File {
        fieldName: string;
        originalFilename: string;
        path: string;
        headers: Record<string, string>;
        size: number;
    }

    type Fields = Record<string, string[]>;
    type Files = Record<string, File[]>;

    class Form extends EventEmitter {
        constructor(options?: FormOptions);
        parse(
            req: IncomingMessage,
            callback: (err: any, fields: Fields, files: Files) => void
        ): void;
    }

    export { Form, FormOptions, Fields, Files, File };
}
