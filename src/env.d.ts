declare module "*.html" {
  const page: Bun.HTMLBundle;
  export default page;
}
declare module "*.light" {
  const url: string;
  export default url;
}
declare module "*.glb" {
  const url: string;
  export default url;
}
