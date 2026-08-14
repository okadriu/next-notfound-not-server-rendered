import { notFound } from "next/navigation";

const PRODUCTS = { 1: "Widget" };

export default async function Product({ params }) {
  const { id } = await params;
  const name = PRODUCTS[id];

  if (!name) {
    notFound();
  }

  return <h1>{name}</h1>;
}
