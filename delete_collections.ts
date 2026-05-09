import chromadb from "npm:chromadb";

const client = new chromadb.HttpClient({ host: 'localhost', port: 8000 });

const collections = await client.listCollections();
console.log(`Found ${collections.length} collections\n`);

for (const col of collections) {
    if (col.name !== "yuki_memories") {
        console.log(`🗑️  Deleting: ${col.name}`);
        await client.deleteCollection({ name: col.name });
    } else {
        console.log(`✅ Keeping: ${col.name}`);
    }
}

console.log("\n" + "=".repeat(50));

const remaining = await client.listCollections();
console.log(`\n✅ Done! Remaining collections: ${remaining.length}`);
for (const col of remaining) {
    console.log(`  - ${col.name}`);
}
