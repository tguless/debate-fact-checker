'use client'

import { useEffect } from 'react'
import { mountPublicVisit } from './public-visit'

export function PublicVisit() {
  useEffect(() => mountPublicVisit(), [])
  return null
}
