import page from "../index.html";

const dir = process.argv[2];
const server = dir
  ? Bun.serve({
      port: Number(process.env.PORT ?? 4173),
      async fetch(request) {
        const { pathname } = new URL(request.url);
        const file = Bun.file(`${dir}${pathname.endsWith("/") ? `${pathname}index.html` : pathname}`);
        return (await file.exists()) ? new Response(file) : new Response("Not found", { status: 404 });
      },
    })
  : Bun.serve({ port: Number(process.env.PORT ?? 3000), routes: { "/": page }, development: true });
console.log(server.url.href);
