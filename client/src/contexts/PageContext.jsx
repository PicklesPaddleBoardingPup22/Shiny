import { createContext, useContext, useState, useCallback } from 'react';

const PageContext = createContext(null);

export function PageContextProvider({ children }) {
  const [pageContext, setPageContextState] = useState({
    page_type: 'other',
  });

  const setPageContext = useCallback((context) => {
    setPageContextState(context);
  }, []);

  const clearPageContext = useCallback(() => {
    setPageContextState({ page_type: 'other' });
  }, []);

  return (
    <PageContext.Provider value={{ pageContext, setPageContext, clearPageContext }}>
      {children}
    </PageContext.Provider>
  );
}

export function usePageContext() {
  const context = useContext(PageContext);
  if (!context) {
    throw new Error('usePageContext must be used within a PageContextProvider');
  }
  return context;
}
