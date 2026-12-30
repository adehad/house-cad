declare module "*.html" {
  const page: Bun.HTMLBundle;
  export default page;
}
declare module "*.glb" {
  const url: string;
  export default url;
}
