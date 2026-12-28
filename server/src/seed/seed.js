#!/usr/bin/env node
'use strict';

/**
 * Loads the JSON dataset into MongoDB.
 *
 *   npm run seed                 # add or update every college in the dataset
 *   npm run seed -- --fresh      # empty the collection first
 *   DATASET_PATH=../data/colleges.json npm run seed
 */

const fs = require('fs');

const config = require('../config');
const db = require('../config/db');
const College = require('../models/College');
const { toCollegeDoc } = require('./transform');

async function main() {
  const fresh = process.argv.includes('--fresh');

  if (!fs.existsSync(config.datasetPath)) {
    console.error(`Dataset not found at ${config.datasetPath}`);
    console.error('Generate it first:  python3 data/generate_dataset.py');
    process.exit(1);
  }

  const payload = JSON.parse(fs.readFileSync(config.datasetPath, 'utf8'));
  const raw = Array.isArray(payload) ? payload : payload.colleges || [];
  if (!raw.length) {
    console.error('Dataset contains no colleges.');
    process.exit(1);
  }

  // bulkWrite skips schema validation, so a mistyped college type or exam in an
  // imported dataset would be stored without a word and then match no filter.
  const docs = raw.map(toCollegeDoc);
  const problems = docs
    .map((doc) => [doc, new College(doc).validateSync()])
    .filter(([, error]) => error)
    .map(([doc, error]) => `  ${doc.collegeId || '(no college_id)'}: ${error.message}`);
  if (problems.length) {
    console.error(`Nothing was written. Colleges with invalid values: ${problems.length}`);
    console.error(problems.slice(0, 10).join('\n'));
    process.exit(1);
  }

  console.log(`connecting to ${config.mongoUri.replace(/\/\/[^@]*@/, '//***@')}`);
  await db.connect();

  if (fresh) {
    await College.deleteMany({});
    console.log('cleared the colleges collection');
  }

  const operations = docs.map((doc) => ({
    updateOne: {
      filter: { collegeId: doc.collegeId },
      update: { $set: doc },
      upsert: true,
    },
  }));

  const result = await College.bulkWrite(operations, { ordered: false });
  const programCount = raw.reduce((total, record) => total + (record.programs || []).length, 0);

  console.log(
    `seeded ${raw.length} colleges / ${programCount} programmes ` +
      `(${result.upsertedCount || 0} inserted, ${result.modifiedCount || 0} updated)`
  );

  // Updating never deletes. The recommender reads the dataset file, so a college
  // that is only in the database shows up in Explore and nowhere else.
  const leftOver = await College.distinct('collegeId', {
    collegeId: { $nin: docs.map((doc) => doc.collegeId) },
  });
  if (leftOver.length) {
    console.log(
      `\nIn the database but not in this dataset (${leftOver.length}): ` +
        `${leftOver.slice(0, 5).join(', ')}${leftOver.length > 5 ? ', ...' : ''}\n` +
        'Run `npm run seed -- --fresh` to remove them.'
    );
  }

  const meta = payload._meta;
  if (meta?.data_disclaimer) {
    console.log(`\nNOTE: ${meta.data_disclaimer}`);
  }

  await db.disconnect();
}

main().catch(async (error) => {
  console.error('seed failed:', error.message);
  try {
    await db.disconnect();
  } catch {
    /* already down */
  }
  process.exit(1);
});
