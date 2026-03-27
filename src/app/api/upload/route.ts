import { NextRequest, NextResponse } from 'next/server'
import { IncomingMessage } from 'http'
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3'
import formidable from 'formidable'
import fs from 'fs'
import { Readable } from 'stream'
import os from 'os';

const s3 = new S3Client({ region: process.env.AWS_REGION })

// Ensure we use Node.js runtime (not Edge) so we can use streams, 'fs', etc.
export const runtime = 'nodejs'

export async function POST(req: NextRequest) {
    try {
        const { fields, files } = await parseMultipartForm(req)

        const attachments = await buildS3Attachments(files)

        console.log('Form fields:', fields)

        return NextResponse.json({ attachments }, { status: 200 })
    } catch (error) {
        console.error('Error in file upload route:', error)
        return NextResponse.json({ error: 'Upload failed' }, { status: 500 })
    }
}

async function parseMultipartForm(req: NextRequest): Promise<{ fields: any; files: any }> {
    const contentType = req.headers.get('content-type') || ''
    if (!contentType.startsWith('multipart/form-data')) {
        throw new Error('Unsupported content type, must be multipart/form-data')
    }

    const arrayBuffer = await req.arrayBuffer()
    const buffer = Buffer.from(arrayBuffer)

    const stream = new Readable()
    stream.push(buffer)
    stream.push(null)

    const incMsg = stream as unknown as IncomingMessage

    incMsg.headers = {
        'content-length': String(buffer.length),
        'content-type': contentType,
    }

    const form = formidable({
        multiples: true,
        uploadDir: os.tmpdir(),
        maxFileSize: 10 * 1024 * 1024, // 10 MB
    })

    return await new Promise((resolve, reject) => {
        form.parse(incMsg, (err, fields, files) => {
            if (err) return reject(err)
            resolve({ fields, files })
        })
    })
}

async function buildS3Attachments(files: Record<string, any>) {
    const attachments = []

    for (const key in files) {
        if (key.startsWith('attachment')) {
            const fileArray = Array.isArray(files[key]) ? files[key] : [files[key]]

            for (const file of fileArray) {
                // e.g. file: { originalFilename, filepath, mimetype, size, etc. }
                const { originalFilename, filepath, mimetype } = file
                const fileBuffer = fs.readFileSync(filepath)
                const s3Key = `inbound-attachments/${Date.now()}-${originalFilename}`

                await s3.send(
                    new PutObjectCommand({
                        Bucket: process.env.S3_BUCKET_NAME!,
                        Key: s3Key,
                        Body: fileBuffer,
                        ContentType: mimetype,
                    })
                )

                attachments.push({
                    filename: originalFilename,
                    contentType: mimetype,
                    s3Key, // or build a URL
                })
            }
        }
    }

    return attachments
}
