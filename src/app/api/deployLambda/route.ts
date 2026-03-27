import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

export async function POST(_req: NextRequest) {
    try {
        const scriptPath = path.join(process.cwd(), 'src', 'lambda-resolvers.js');
        const lambdaScriptRaw = fs.readFileSync(scriptPath, 'utf-8');
        const lambdaScriptBase64 = Buffer.from(lambdaScriptRaw, 'utf-8').toString('base64');

        const updateLambdaMutation = `
          mutation updateLambda($input: UpdateLambdaInput!) {
            updateLambda(input: $input)
          }
        `;

        const variables = {
            input: {
                deploymentID: process.env.DGRAPH_DEPLOYMENT_ID,
                tenantID: parseInt(process.env.DGRAPH_TENANT_ID ?? '0', 10),
                lambdaScript: lambdaScriptBase64,
            },
        };

        const response = await fetch(process.env.DGRAPH_CEREBRO_ENDPOINT!, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${process.env.CEREBRO_JWT}`,
            },
            body: JSON.stringify({ query: updateLambdaMutation, variables }),
        });

        const data = await response.json();
        if (!response.ok || data.errors) {
            return NextResponse.json({ error: 'Failed to update lambda', details: data.errors }, { status: 500 });
        }

        return NextResponse.json({
            message: 'Successfully deployed lambda script to Dgraph Cloud',
            result: data.data.updateLambda,
        });
    } catch (error: any) {
        console.error('Error deploying lambda:', error);
        return NextResponse.json({ error: 'Deployment error', details: String(error) }, { status: 500 });
    }
}
