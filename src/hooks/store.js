import { createContext, useContext } from 'react'

export const AuthContext = createContext(null)
export const ProductContext = createContext(null)
export const CartContext = createContext(null)
export const DesignContext = createContext(null)

export const useAuth = () => useContext(AuthContext)
export const useProducts = () => useContext(ProductContext)
export const useCart = () => useContext(CartContext)
export const useDesigns = () => useContext(DesignContext)
