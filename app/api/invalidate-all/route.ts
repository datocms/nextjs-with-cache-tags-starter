/*
 *  This route handler serves to completely invalidate the project's cache. It
 *  can be useful to start from a clean slate in case of problems.
 */

import { revalidateTag } from 'next/cache';
import { NextResponse } from 'next/server';
import { truncateAssociationsTable } from '@/lib/database';
import { EVERY_QUERY_TAG } from '@/lib/fetch-content';

export async function POST(request: Request) {
  if (request.headers.get('Webhook-Token') !== process.env.WEBHOOK_TOKEN) {
    return NextResponse.json(
      {
        error:
          'You need to provide a secret token in the `Webhook-Token` header for this endpoint.',
      },
      { status: 401 },
    );
  }

  revalidateTag(EVERY_QUERY_TAG, { expire: 0 });

  await truncateAssociationsTable();

  return NextResponse.json({});
}
